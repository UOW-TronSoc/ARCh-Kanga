# kanga_mission

Coordinate autonomous excavation and task execution.

## mission_manager

The planned mission manager handles autonomous excavation. It sequences
navigation to the dig area, excavation, transport and unloading. It tracks
progress and decides when to repeat a cycle, pause or finish.

## Boundary

Send navigation goals to `kanga_nav2` and request excavation actions from
the excavator subsystem. Monitor localisation health and action results
before advancing. Drive and excavator controllers retain actuator control.
