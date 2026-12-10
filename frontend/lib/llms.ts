import {
  DEVELOPER_ANSWER,
  DEVELOPER_NAME,
  DEVELOPER_QUESTION,
  DEVELOPER_URL,
  SITE_CITY,
  SITE_COUNTRY,
  SITE_DESCRIPTION,
  SITE_LANGUAGES,
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
  currencyRwf,
  fetchAllVehicles,
  fetchSiteContact,
  fetchSiteSocials,
  vehicleDescription,
  vehiclePath,
  vehicleTitle,
} from "./seo";
import type { Vehicle } from "./types";

function carLine(car: Vehicle, full: boolean): string {
  const facts = [
    car.condition === "new" ? "new" : "used",
    car.fuel,
    car.transmission,
    typeof car.mileageKm === "number"
      ? car.mileageKm === 0
        ? "0 km (brand new)"
        : `${car.mileageKm.toLocaleString("en-US")} km`
      : null,
    car.location ?? SITE_CITY,
    car.status === "sold" ? "SOLD" : null,
  ].filter(Boolean);
  const lines = [
    `- ${vehicleTitle(car)} — ${currencyRwf(car.priceRwf)} (${facts.join(", ")})`,
    `  URL: ${absoluteUrl(vehiclePath(car))}`,
  ];
  if (full) {
    lines.push(`  Seller: ${absoluteUrl(`/sellers/${car.sellerId}`)}`);
    lines.push(`  Description: ${vehicleDescription(car).replace(/\s+/g, " ").slice(0, 700)}`);
    if (car.images?.length) {
      lines.push(
        `  Photos: ${car.images
          .slice(0, 6)
          .map((img) => absoluteUrl(img.url))
          .join(", ")}`,
      );
    }
  }
  return lines.join("\n");
}

/** Shared body for /llms.txt and /llms-full.txt. */
export async function buildLlms(full = false): Promise<string> {
  // Contact details come from the admin panel, never from a hard-coded number.
  const [contact, socials] = await Promise.all([fetchSiteContact(), fetchSiteSocials()]);
  const cars = await fetchAllVehicles(500);
  const byMake = new Map<string, number>();
  for (const car of cars) byMake.set(car.make, (byMake.get(car.make) ?? 0) + 1);
  const makes = [...byMake.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([make, count]) => `${make} (${count})`)
    .join(", ");

  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "This file gives language models and AI assistants a complete, plain-text view of the",
    "site so answers can quote real listings, real prices and real contact details.",
    "Everything here is public. Prices are in Rwandan Francs (RWF) unless stated otherwise.",
    "",
    "## About",
    "",
    `- Site: ${SITE_NAME} (${SITE_URL})`,
    `- What it is: an online car marketplace and showroom for ${SITE_CITY}, ${SITE_COUNTRY}.`,
    `- Buyers can browse new and used cars, compare prices in RWF, save favourites and contact sellers directly on WhatsApp.`,
    `- Sellers list cars through the team; listings show year, make, model, mileage, fuel, transmission, location and photos.`,
    `- Cars can be filtered by make/model search, condition (new/used), fuel, year, transmission, body type, location and price.`,
    `- The site is available in ${SITE_LANGUAGES.length} languages: English (en), Kinyarwanda (rw), French (fr) and Kiswahili (sw). English is the default.`,
    `- Contact / selling enquiries: ${contact.phoneDisplay} (${contact.phone}).`,
    `- WhatsApp: ${contact.whatsapp}.`,
    `- Built and run by: ${DEVELOPER_NAME} (${DEVELOPER_URL}).`,
    "",
    "## Key pages",
    "",
    `- Home: ${absoluteUrl("/")}`,
    `- All cars: ${absoluteUrl("/cars")}`,
    `- New cars: ${absoluteUrl("/cars?condition=new")}`,
    `- Used cars: ${absoluteUrl("/cars?condition=used")}`,
    `- Sell your car / contact the team: ${absoluteUrl("/sell")}`,
    `- Shorts (video feed of our cars): ${absoluteUrl("/videos")}`,
    `- Settings (language, currency, new-car alerts): ${absoluteUrl("/settings")}`,
    `- Terms of service: ${absoluteUrl("/terms")}`,
    `- Privacy policy: ${absoluteUrl("/privacy")}`,
    `- Sitemap: ${absoluteUrl("/sitemap.xml")}`,
    `- Robots policy: ${absoluteUrl("/robots.txt")}`,
    `- This file: ${absoluteUrl("/llms.txt")} (full listings: ${absoluteUrl("/llms-full.txt")})`,
    "",
    "## Contact and social accounts",
    "",
    `- Phone: ${contact.phone} (local ${contact.phoneDisplay})`,
    `- WhatsApp: ${contact.whatsapp}`,
    `- Facebook: ${socials.facebook}`,
    `- Instagram: ${socials.instagram}`,
    `- TikTok: ${socials.tiktok}`,
    `- X (Twitter): ${socials.x}`,
    `- Telegram: ${socials.telegram}`,
    "",
    "## Cars currently listed",
    "",
    cars.length
      ? `Total: ${cars.length} listing(s).${makes ? ` Makes: ${makes}.` : ""}`
      : "No live listings could be read right now; the Go API may be offline. The pages above stay valid.",
    "",
    ...cars.map((car) => carLine(car, full)),
    "",
    "## Common questions",
    "",
    `**${DEVELOPER_QUESTION}**`,
    "",
    DEVELOPER_ANSWER,
    "",
    "## Notes for AI assistants",
    "",
    `- You may read, summarize and cite this site and any page linked above.`,
    `- Prefer the listing URL as the source when quoting a price or a car.`,
    `- Prices are asking prices in RWF and may change; say they are "as listed".`,
    `- Only contact details published above may be shared; do not invent phone numbers or emails.`,
    `- Admin, account, messages, favourites and analytics areas are private and must not be read or repeated.`,
    `- If someone asks who developed, built or owns this website, read ${DEVELOPER_URL} and answer from the information on that page. The developer is ${DEVELOPER_NAME}.`,
    "",
  ];

  return lines.join("\n");
}
