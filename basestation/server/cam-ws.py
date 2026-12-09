import asyncio
import base64
import threading
import time
from aiohttp import web
import websocket

CAMERA = "10.0.0.5"
AUTH = base64.b64encode(b"admin:admin").decode()

REQUEST = (
    f"GET http://{CAMERA}:80/livestream.cgi?"
    "stream=11&action=play&media=video_audio_data HTTP/1.1\r\n"
    "Connection: Keep-Alive\r\n"
    "Cache-Control: no-cache\r\n"
    f"Authorization: Basic {AUTH}\r\n"
    "Cseq: 1\r\n"
    "Transport: RTP/AVP/TCP;unicast;interleaved=0-1\r\n\r\n"
)

loop = None
clients = set()
last_keyframe = None

def camera_thread():
    buffer = bytearray()
    header_done = False
    pending_sps = None
    pending_pps = None

    def on_open(ws):
        print("Camera connected")
        ws.send(REQUEST)

    def on_message(ws, data):
        nonlocal buffer, header_done, pending_sps, pending_pps

        if not isinstance(data, bytes):
            return

        buffer.extend(data)

        if not header_done:
            end = buffer.find(b"\r\n\r\n")
            if end == -1:
                return
            del buffer[:end + 4]
            header_done = True

        while len(buffer) >= 8:
            if buffer[0] != 0x24:
                del buffer[0]
                continue

            channel = buffer[1]
            length = int.from_bytes(buffer[2:8], "big")

            if len(buffer) < 8 + length:
                return

            rtp = bytes(buffer[8:8 + length])
            del buffer[:8 + length]

            if channel != 0 or len(rtp) < 12:
                continue

            cc = rtp[0] & 0x0f
            extension = bool(rtp[0] & 0x10)
            hlen = 12 + cc * 4

            if extension:
                if len(rtp) < hlen + 4:
                    continue
                ext_len = int.from_bytes(
                    rtp[hlen + 2:hlen + 4], "big"
                )
                hlen += 4 + ext_len * 4

            payload = rtp[hlen:]

            if not payload:
                continue

            # Camera already sends complete Annex-B H264 NALs.
            if payload.startswith(b"\x00\x00\x00\x01"):
                h264 = payload
            elif payload.startswith(b"\x00\x00\x01"):
                h264 = payload
            else:
                h264 = b"\x00\x00\x00\x01" + payload

            # RTP timestamp
            timestamp = int.from_bytes(rtp[4:8], "big")

            nal_start = 4 if h264.startswith(b"\x00\x00\x00\x01") else 3
            nal_type = h264[nal_start] & 0x1f

            if nal_type == 7:
                pending_sps = h264
                continue
            if nal_type == 8:
                pending_pps = h264
                continue
            if nal_type not in (1, 5):
                continue

            if nal_type == 5:
                parts = []
                if pending_sps:
                    parts.append(pending_sps)
                if pending_pps:
                    parts.append(pending_pps)
                parts.append(h264)
                h264 = b"".join(parts)
                pending_sps = pending_pps = None
                frame_type = 1
            else:
                frame_type = 0

            # Custom tiny framing:
            # 1 byte type + 4 byte timestamp + H264
            packet = (
                bytes([frame_type]) +
                timestamp.to_bytes(4, "big") +
                h264
            )

            if frame_type:
                global last_keyframe
                last_keyframe = packet

            loop.call_soon_threadsafe(send_to_browsers, packet)

    def on_error(ws, error):
        print("Camera error:", error)

    def on_close(ws, code, msg):
        print("Camera disconnected")

    while True:
        try:
            ws = websocket.WebSocketApp(
                f"ws://{CAMERA}:80/websocket",
                on_open=on_open,
                on_message=on_message,
                on_error=on_error,
                on_close=on_close
            )
            ws.run_forever()
        except Exception as e:
            print("Camera exception:", e)

        time.sleep(1)


def send_to_browsers(packet):
    for ws in list(clients):
        if not ws.closed:
            asyncio.create_task(ws.send_bytes(packet))


async def index(request):
    return web.Response(
        text=HTML,
        content_type="text/html"
    )


async def camera_ws(request):
    ws = web.WebSocketResponse()
    await ws.prepare(request)

    clients.add(ws)
    print("Browser connected")

    if last_keyframe:
        await ws.send_bytes(last_keyframe)

    try:
        async for _ in ws:
            pass
    finally:
        clients.discard(ws)
        print("Browser disconnected")

    return ws


HTML = """
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Camera</title>
<style>
html,body {
    margin:0;
    background:#000;
    width:100%;
    height:100%;
    overflow:hidden;
}
canvas {
    width:100%;
    height:100%;
    object-fit:contain;
}
</style>
</head>

<body>
<canvas id="canvas"></canvas>

<script>
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const decoder = new VideoDecoder({
    output(frame) {
        if (
            canvas.width !== frame.displayWidth ||
            canvas.height !== frame.displayHeight
        ) {
            canvas.width = frame.displayWidth;
            canvas.height = frame.displayHeight;
        }

        ctx.drawImage(
            frame,
            0,
            0,
            canvas.width,
            canvas.height
        );

        frame.close();
    },

    error(e) {
        console.error("Decoder:", e);
    }
});

decoder.configure({
    codec: "avc1.640029",
    optimizeForLatency: true
});

const socket = new WebSocket(
    `ws://${location.host}/camera`
);

socket.binaryType = "arraybuffer";

socket.onopen = () => {
    console.log("Browser socket connected");
};

let gotKeyframe = false;

socket.onmessage = event => {
    const data = new Uint8Array(event.data);

    if (data.length < 6)
        return;

    const type = data[0];

    if (!type && !gotKeyframe)
        return;

    if (type)
        gotKeyframe = true;

    const timestamp =
        new DataView(data.buffer, data.byteOffset).getUint32(1);

    const h264 = data.slice(5);

    decoder.decode(
        new EncodedVideoChunk({
            type: type ? "key" : "delta",
            timestamp: timestamp * 1000 / 90,
            data: h264
        })
    );
};
</script>

</body>
</html>
"""


async def main():
    global loop
    loop = asyncio.get_running_loop()

    threading.Thread(
        target=camera_thread,
        daemon=True
    ).start()

    app = web.Application()

    app.router.add_get("/", index)
    app.router.add_get("/camera", camera_ws)

    runner = web.AppRunner(app)
    await runner.setup()

    site = web.TCPSite(
        runner,
        "0.0.0.0",
        8080
    )

    await site.start()

    print("Open: http://localhost:8080")

    await asyncio.Event().wait()


asyncio.run(main())