-- Uses the stock car profile from the checksum-verified OSRM 26.11.0 archive.
package.path = os.getenv("HOOMA_OSRM_LUA_PATH") .. ";" .. package.path
local car = require("car")
local original_setup = car.setup

car.setup = function()
  local profile = original_setup()
  -- Stock car can keep restricted ways for local access. HOOMA routes public
  -- motor access only, using the stock directional motorcar/access hierarchy.
  for restriction in pairs(profile.restricted_access_tag_list) do
    profile.access_tag_blacklist[restriction] = true
  end
  profile.restricted_access_tag_list = {}
  profile.restricted_highway_whitelist = {}
  return profile
end

return car
