cmake_minimum_required(VERSION 3.8)
project(kanga_perception)

find_package(ament_cmake REQUIRED)

install(FILES README.md
  DESTINATION share/${PROJECT_NAME}
)

install(DIRECTORY nodes
  DESTINATION share/${PROJECT_NAME}
  FILES_MATCHING PATTERN "README.md"
)

ament_package()
