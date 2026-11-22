/**
 * DEVELOPMENT FIXTURE: a few dozen US ZIP centroids (approximate) so "near me"
 * works offline and in tests. Production loads the full GeoNames dataset with
 * `pnpm geo:import US` (≈41k US ZIPs; add more countries as you expand).
 * [postalCode, placeName, stateCode, stateName, lat, lng]
 */
export const GEO_FIXTURE_US: [string, string, string, string, number, number][] = [
  ["78701", "Austin", "TX", "Texas", 30.2711, -97.7437],
  ["78704", "Austin", "TX", "Texas", 30.2429, -97.7658],
  ["78745", "Austin", "TX", "Texas", 30.2077, -97.7956],
  ["78664", "Round Rock", "TX", "Texas", 30.5148, -97.6681],
  ["78613", "Cedar Park", "TX", "Texas", 30.5052, -97.8203],
  ["78626", "Georgetown", "TX", "Texas", 30.6327, -97.6779],
  ["78205", "San Antonio", "TX", "Texas", 29.4246, -98.4895],
  ["77002", "Houston", "TX", "Texas", 29.7564, -95.3653],
  ["75201", "Dallas", "TX", "Texas", 32.7876, -96.7994],
  ["76102", "Fort Worth", "TX", "Texas", 32.7541, -97.3307],
  ["10001", "New York", "NY", "New York", 40.7506, -73.9972],
  ["10011", "New York", "NY", "New York", 40.7419, -74.0005],
  ["11201", "Brooklyn", "NY", "New York", 40.6943, -73.9903],
  ["07302", "Jersey City", "NJ", "New Jersey", 40.7202, -74.0461],
  ["90012", "Los Angeles", "CA", "California", 34.0614, -118.2385],
  ["90028", "Los Angeles", "CA", "California", 34.0997, -118.3264],
  ["90401", "Santa Monica", "CA", "California", 34.0168, -118.4950],
  ["94103", "San Francisco", "CA", "California", 37.7726, -122.4099],
  ["94612", "Oakland", "CA", "California", 37.8111, -122.2689],
  ["60601", "Chicago", "IL", "Illinois", 41.8857, -87.6181],
  ["60614", "Chicago", "IL", "Illinois", 41.9227, -87.6533],
  ["60201", "Evanston", "IL", "Illinois", 42.0549, -87.6945],
  ["98101", "Seattle", "WA", "Washington", 47.6114, -122.3305],
  ["33130", "Miami", "FL", "Florida", 25.7672, -80.2058],
  ["80202", "Denver", "CO", "Colorado", 39.7528, -104.9992],
  ["85004", "Phoenix", "AZ", "Arizona", 33.4515, -112.0686],
  ["02108", "Boston", "MA", "Massachusetts", 42.3572, -71.0649],
  ["30303", "Atlanta", "GA", "Georgia", 33.7527, -84.3915],
];
