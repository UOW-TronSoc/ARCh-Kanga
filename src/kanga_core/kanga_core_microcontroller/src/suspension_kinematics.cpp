#include "kanga_core_microcontroller/suspension_kinematics.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace kanga_core_microcontroller
{
namespace
{

constexpr double kTwoPi = 6.28318530717958647693;

// Small tolerance used when checking the inverse-cosine argument.
constexpr double kAcosTolerance = 1e-12;

}  // namespace

LinearSuspensionKinematics::LinearSuspensionKinematics(
  const double diff_bar_limit_rad,
  const double suspension_limit_rad,
  const SuspensionLinkageGeometry geometry)
: diff_bar_limit_rad_(diff_bar_limit_rad),
  suspension_limit_rad_(suspension_limit_rad),
  geometry_(geometry)
{
  if (!std::isfinite(diff_bar_limit_rad_) || diff_bar_limit_rad_ <= 0.0) {
    throw std::invalid_argument("diff_bar_limit_rad must be finite and > 0");
  }
  if (!std::isfinite(suspension_limit_rad_) || suspension_limit_rad_ <= 0.0) {
    throw std::invalid_argument("suspension_limit_rad must be finite and > 0");
  }
  if (!std::isfinite(geometry_.l1_mm) || geometry_.l1_mm <= 0.0 ||
    !std::isfinite(geometry_.l2_mm) || geometry_.l2_mm <= 0.0 ||
    !std::isfinite(geometry_.l3_mm) || geometry_.l3_mm <= 0.0)
  {
    throw std::invalid_argument("suspension linkage lengths must be finite and > 0");
  }
  if (!std::isfinite(geometry_.theta_at_beta_zero_rad)) {
    throw std::invalid_argument("theta_at_beta_zero_rad must be finite");
  }
  if (!std::isfinite(geometry_.pivot_spacing_mm) || geometry_.pivot_spacing_mm < 0 ||
    !std::isfinite(geometry_.axis_pitch_rad))
  {
    throw std::invalid_argument("invalid RSSR pivot geometry");
  }
  if (spatial()) {
    // Neutral rod is in the sagittal plane. Recover the small pivot height
    // offset from the exact rod length rather than rounded drawing projections.
    const auto & g = geometry_;
    const double dx = g.pivot_spacing_mm - g.l1_mm * std::cos(g.theta_at_beta_zero_rad);
    if (std::abs(dx) >= g.l2_mm) {
      throw std::invalid_argument("RSSR rod cannot reach the neutral mount");
    }
    height_mm_ = std::sqrt(g.l2_mm * g.l2_mm - dx * dx) -
      g.l1_mm * std::sin(g.theta_at_beta_zero_rad);
    arm_angle(diff_bar_limit_rad_);
    arm_angle(-diff_bar_limit_rad_);
  }
}

// Left half of the spatial RSSR. Coordinates are rearward, lateral and up,
// relative to the shoulder axis at the lower ball joint's lateral station.
// Rodrigues rotation of the bar end about (cos(pitch), 0, sin(pitch))
// in ROS axes gives the upper ball centre below.
double LinearSuspensionKinematics::arm_angle(const double beta) const
{
  const auto & g = geometry_;
  const double swing = g.l3_mm * std::sin(beta);
  const double x = g.pivot_spacing_mm + swing * std::sin(g.axis_pitch_rad);
  const double y = g.l3_mm * (std::cos(beta) - 1.0);
  const double z = height_mm_ + swing * std::cos(g.axis_pitch_rad);

  // |(x,y,z) - (L1 cos(theta),0,-L1 sin(theta))| = L2.
  // Choose the below-pivot assembly branch continuous through neutral.
  const double radius = std::hypot(x, z);
  const double c = (radius * radius + y * y + g.l1_mm * g.l1_mm - g.l2_mm * g.l2_mm) /
    (2.0 * g.l1_mm * radius);
  if (!std::isfinite(c) || std::abs(c) > 1.0 + kAcosTolerance) {
    throw std::domain_error("RSSR linkage cannot close");
  }
  return std::acos(std::clamp(c, -1.0, 1.0)) - std::atan2(z, x) -
         g.theta_at_beta_zero_rad;
}

// Both joint coordinates decrease with beta on the CAD travel interval.
// Invert their sum, giving both measured shoulders equal weight even when
// compliance prevents the two rods from closing simultaneously.
double LinearSuspensionKinematics::estimate_diff_bar_angle(
  const double left_rad, const double right_rad) const
{
  if (!spatial() || !std::isfinite(left_rad) || !std::isfinite(right_rad)) {
    throw std::invalid_argument("expected two finite RSSR shoulder angles");
  }
  double low = -diff_bar_limit_rad_;
  double high = diff_bar_limit_rad_;
  for (int i = 0; i < 36; ++i) {
    const double beta = (low + high) / 2;
    const auto q = map_diff_bar_angle(beta);
    if (q.left_suspension_rad + q.right_suspension_rad > left_rad + right_rad) {
      low = beta;
    } else {
      high = beta;
    }
  }
  return (low + high) / 2;
}

SuspensionJointPositions LinearSuspensionKinematics::map_diff_bar_angle(
  const double diff_bar_angle_rad) const
{
  if (!std::isfinite(diff_bar_angle_rad)) {
    throw std::invalid_argument("diff_bar_angle_rad must be finite");
  }

  // beta: differential-bar angle, bounded to the configured mechanical limit.
  const double beta = std::clamp(
    diff_bar_angle_rad, -diff_bar_limit_rad_, diff_bar_limit_rad_);
  const bool diff_bar_was_clamped = beta != diff_bar_angle_rad;

  if (spatial()) {
    // Reflection reverses both the bar input and the shoulder joint axis.
    return {beta, arm_angle(beta), -arm_angle(-beta), diff_bar_was_clamped};
  }

  // The 3-D linkage closure equation reduces to
  //   p*cos(theta) + q*sin(theta) + r = 0
  // where q and r are functions of beta.
  const double sin_theta_0 = std::sin(geometry_.theta_at_beta_zero_rad);
  const double cos_theta_0 = std::cos(geometry_.theta_at_beta_zero_rad);
  const double sin_beta = std::sin(beta);
  const double cos_beta = std::cos(beta);

  const double offset = geometry_.l2_mm - geometry_.l1_mm * sin_theta_0;

  const double p = -geometry_.l1_mm * cos_theta_0;
  const double q = offset - geometry_.l3_mm * sin_beta;
  const double r =
    (geometry_.l1_mm * geometry_.l1_mm *
    (1.0 + cos_theta_0 * cos_theta_0) +
    geometry_.l3_mm * geometry_.l3_mm *
    (cos_beta - 1.0) * (cos_beta - 1.0) +
    q * q - geometry_.l2_mm * geometry_.l2_mm) /
    (2.0 * geometry_.l1_mm);

  // Combine p*cos(theta) + q*sin(theta) into
  //   magnitude*cos(theta - phi),
  // with magnitude = sqrt(p^2 + q^2) and phi = atan2(q, p).
  const double magnitude = std::hypot(p, q);
  double phi = std::atan2(q, p);
  if (phi < 0.0) {
    phi += kTwoPi;
  }

  // Solve
  //   cos(theta - phi) = -r / magnitude.
  // The minus branch corresponds to the physical assembly configuration and
  // gives the configured theta reference when beta = 0.
  const double raw_acos_argument = -r / magnitude;
  if (raw_acos_argument < -1.0 - kAcosTolerance ||
    raw_acos_argument > 1.0 + kAcosTolerance)
  {
    throw std::domain_error(
            "suspension linkage has no real solution for the requested diff bar angle");
  }

  const double acos_argument = std::clamp(raw_acos_argument, -1.0, 1.0);
  const double theta = phi - std::acos(acos_argument);

  // The existing API uses zero suspension angle at beta = 0 and the opposite
  // sign convention to the geometric theta angle. Preserve that convention by
  // returning the negative displacement from the configured physical reference.
  const double suspension_angle_unbounded =
    -(theta - geometry_.theta_at_beta_zero_rad);
  const double suspension_angle = std::clamp(
    suspension_angle_unbounded, -suspension_limit_rad_, suspension_limit_rad_);
  const bool suspension_was_clamped = suspension_angle != suspension_angle_unbounded;

  return {
    beta,
    suspension_angle,
    suspension_angle,
    diff_bar_was_clamped || suspension_was_clamped,
  };
}

ShoulderSlopes LinearSuspensionKinematics::shoulder_slopes(
  const double diff_bar_angle_rad) const
{
  if (!std::isfinite(diff_bar_angle_rad)) {
    throw std::invalid_argument("diff_bar_angle_rad must be finite");
  }

  // A small bounded finite difference is deliberately used here instead of
  // duplicating the derivative of the nonlinear closure equation. The mapping
  // remains the single source of truth, including future profile changes.
  constexpr double kDerivativeStepRad = 1e-6;
  const double beta = std::clamp(
    diff_bar_angle_rad, -diff_bar_limit_rad_, diff_bar_limit_rad_);
  const double beta_lower = std::max(-diff_bar_limit_rad_, beta - kDerivativeStepRad);
  const double beta_upper = std::min(diff_bar_limit_rad_, beta + kDerivativeStepRad);
  const auto lower = map_diff_bar_angle(beta_lower);
  const auto upper = map_diff_bar_angle(beta_upper);
  const double step = beta_upper - beta_lower;
  return {
    (upper.left_suspension_rad - lower.left_suspension_rad) / step,
    (upper.right_suspension_rad - lower.right_suspension_rad) / step,
  };
}

}  // namespace kanga_core_microcontroller
