# twist_validator

Planned Kanga node. Validate each camera's native velocity independently
before it reaches the EKF.

## Interfaces

- Match each view's `odom` and `odom_info` by measurement stamp. Reject
  lost tracking, stale or malformed samples, invalid covariance and
  implausible motion. Preserve valid stationary measurements.
- Publish accepted `geometry_msgs/msg/TwistWithCovarianceStamped` samples
  on that view's `twist` topic in `base_link` at the original timestamp.
- Report last valid update age, rejection reasons and contributing cameras.
  Detect silent publishers as well as explicit tracking loss.

Verify the velocity reference point before applying any frame correction.
Transform covariance consistently if conversion is required. Forward each
accepted sample without averaging across cameras or integrating poses.
