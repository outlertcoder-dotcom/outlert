/** Two-level category tree for the US launch. Icons are Lucide names. */
export const CATEGORY_TREE: { slug: string; name: string; icon: string; children: [slug: string, name: string][] }[] = [
  {
    slug: "electronics",
    name: "Electronics",
    icon: "Smartphone",
    children: [
      ["phones-tablets", "Phones & Tablets"],
      ["computers", "Computers & Laptops"],
      ["tv-audio", "TV & Audio"],
      ["gaming", "Gaming"],
      ["smart-home", "Smart Home"],
      ["cameras", "Cameras"],
    ],
  },
  {
    slug: "fashion",
    name: "Fashion",
    icon: "Shirt",
    children: [
      ["womens-clothing", "Women's Clothing"],
      ["mens-clothing", "Men's Clothing"],
      ["shoes", "Shoes"],
      ["bags-accessories", "Bags & Accessories"],
      ["jewelry-watches", "Jewelry & Watches"],
    ],
  },
  {
    slug: "home-garden",
    name: "Home & Garden",
    icon: "Sofa",
    children: [
      ["furniture", "Furniture"],
      ["kitchen-dining", "Kitchen & Dining"],
      ["home-decor", "Home Decor"],
      ["tools-improvement", "Tools & Home Improvement"],
      ["garden-outdoor", "Garden & Outdoor"],
      ["appliances", "Appliances"],
    ],
  },
  {
    slug: "food-dining",
    name: "Food & Dining",
    icon: "UtensilsCrossed",
    children: [
      ["restaurants", "Restaurants"],
      ["cafes-bakeries", "Cafes & Bakeries"],
      ["groceries", "Groceries"],
      ["food-delivery", "Food Delivery"],
    ],
  },
  {
    slug: "travel",
    name: "Travel",
    icon: "Plane",
    children: [
      ["hotels-stays", "Hotels & Stays"],
      ["flights", "Flights"],
      ["car-rental", "Car Rental"],
      ["tours-experiences", "Tours & Experiences"],
      ["cruises", "Cruises"],
    ],
  },
  {
    slug: "beauty-health",
    name: "Beauty & Health",
    icon: "Sparkles",
    children: [
      ["skincare", "Skincare"],
      ["makeup", "Makeup"],
      ["hair-care", "Hair Care"],
      ["fitness", "Fitness"],
      ["wellness", "Wellness & Supplements"],
    ],
  },
  {
    slug: "services",
    name: "Services",
    icon: "Wrench",
    children: [
      ["home-services", "Home Services"],
      ["auto-services", "Auto Services"],
      ["professional-services", "Professional Services"],
      ["education-classes", "Education & Classes"],
      ["pet-services", "Pet Services"],
    ],
  },
  {
    slug: "entertainment",
    name: "Entertainment",
    icon: "Ticket",
    children: [
      ["events-tickets", "Events & Tickets"],
      ["streaming", "Streaming"],
      ["books-media", "Books & Media"],
      ["hobbies", "Hobbies & Crafts"],
    ],
  },
  {
    slug: "sports-outdoors",
    name: "Sports & Outdoors",
    icon: "Bike",
    children: [
      ["exercise-equipment", "Exercise Equipment"],
      ["camping-hiking", "Camping & Hiking"],
      ["cycling", "Cycling"],
      ["team-sports", "Team Sports"],
    ],
  },
  {
    slug: "kids-baby",
    name: "Kids & Baby",
    icon: "Baby",
    children: [
      ["toys", "Toys"],
      ["baby-gear", "Baby Gear"],
      ["kids-clothing", "Kids' Clothing"],
    ],
  },
  {
    slug: "automotive",
    name: "Automotive",
    icon: "Car",
    children: [
      ["car-parts", "Parts"],
      ["car-accessories", "Accessories"],
      ["car-care", "Car Care"],
    ],
  },
  {
    slug: "software-digital",
    name: "Software & Digital",
    icon: "AppWindow",
    children: [
      ["software", "Software"],
      ["online-courses", "Online Courses"],
      ["digital-games", "Digital Games"],
      ["web-hosting", "Web & Hosting"],
    ],
  },
  {
    slug: "pets",
    name: "Pets",
    icon: "PawPrint",
    children: [
      ["pet-food", "Pet Food"],
      ["pet-supplies", "Pet Supplies"],
    ],
  },
];

/** Platform settings defaults. Owners change these in /owner/settings (Phase 8). */
export const PLATFORM_SETTING_DEFAULTS: Record<string, unknown> = {
  "channels.maxPerUser": 1,
  "defaults.timeZone": "America/New_York",
  "defaults.currency": "USD",
  "defaults.country": "US",
  "deals.minDiscountPercent": 10,
  "moderation.autoHideReportThreshold": 3,
  "moderation.newChannelApprovalsRequired": 3,
  "appeals.windowDays": 30,
  "risk.extremeDiscountPercent": 80,
  "risk.suspiciousDiscountPercent": 60,
  "analytics.rawRetentionDays": 90,
  "ranking.weights": { interest: 0.3, follow: 0.2, fresh: 0.15, engagement: 0.15, geo: 0.1, discount: 0.1 },
  "ranking.explorationShare": 0.15,
  "ranking.maxPerChannelPerPage": 2,
  "notifications.retentionDays": 180,
};
