#pragma once

namespace kanga_core_microcontroller
{

struct SuspensionJointPositions
{
  double diff_bar_rad;
  double left_suspension_rad;
  double right_suspension_rad;
  bool input_was_clamped;
};

struct SuspensionLinkageGeometry
{
  double l1_mm;
  double l2_mm;
  double l3_mm;
  double theta_at_beta_zero_rad;
  // Zero spacing selects the legacy 2025 linkage.
  double pivot_spacing_mm{0.0};
  double axis_pitch_rad{0.0};
};

struct ShoulderSlopes
{
  double left;
  double right;
};

class LinearSuspensionKinematics
{
public:
  LinearSuspensionKinematics(
    double diff_bar_limit_rad,
    double suspension_limit_rad,
    SuspensionLinkageGeometry geometry);

  SuspensionJointPositions map_diff_bar_angle(double diff_bar_angle_rad) const;

  ShoulderSlopes shoulder_slopes(double beta) const;
  double estimate_diff_bar_angle(double left_rad, double right_rad) const;
  bool spatial() const {return geometry_.pivot_spacing_mm > 0.0;}

private:
  double arm_angle(double beta) const;
  double height_mm_{0.0};
  double diff_bar_limit_rad_;
  double suspension_limit_rad_;
  SuspensionLinkageGeometry geometry_;
};

}  // namespace kanga_core_microcontroller
