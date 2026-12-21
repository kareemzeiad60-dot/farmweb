// The farm's country decides which public holidays are listed.

async function refreshRegionData() {
  await syncOfficialHolidays();
}

function getCountryCode(countryName) {
  const codes = {
    Egypt: "EG",
    "Saudi Arabia": "SA",
    "United Arab Emirates": "AE",
    Jordan: "JO",
    "United States": "US",
    "United Kingdom": "GB",
    Canada: "CA",
    Australia: "AU",
  };
  return codes[countryName] || "";
}

// Takes the country chosen in Farm profile as the holiday region, then refreshes the holidays.
// A country without a code ("Other") keeps the region the farm already has.
async function syncRegionFromProfile(userId = currentUser?.id) {
  if (currentUser?.id !== userId) return;
  const countryCode = getCountryCode(farmProfile.country);
  if (countryCode) {
    farmRegion = { code: `country-${countryCode}`, name: farmProfile.country, countryCode, countryName: farmProfile.country, regionCode: "" };
  }
  if (isSupabaseMode && !currentFarmId) return;
  await refreshRegionData();
}

function reportRegionError(error) {
  console.error("Could not update the public holidays for the farm's country.", error);
}
