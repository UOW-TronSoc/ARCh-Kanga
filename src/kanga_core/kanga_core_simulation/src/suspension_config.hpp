#pragma once

#include <cmath>
#include <memory>
#include <stdexcept>

#include <sdf/Element.hh>
#include "kanga_core_microcontroller/suspension_kinematics.hpp"

namespace kanga_core_simulation
{
inline kanga_core_microcontroller::LinearSuspensionKinematics suspension_kinematics(
  const std::shared_ptr<const sdf::Element> & sdf)
{
  const auto read = [&sdf](const char * key) {
      if (!sdf->HasElement(key)) {
        throw std::runtime_error(std::string("Missing linkage parameter: ") + key);
      }
      return sdf->Get<double>(key);
    };
  const double rad = std::acos(-1.0) / 180.0;
  return {read("diff_bar_limit_rad"), read("suspension_limit_deg") * rad,
    {read("suspension_linkage_l1_mm"), read("suspension_linkage_l2_mm"),
      read("suspension_linkage_l3_mm"), read("suspension_theta_at_beta_zero_deg") * rad,
      read("suspension_pivot_spacing_mm"), read("suspension_axis_pitch_deg") * rad}};
}
}  // namespace kanga_core_simulation
