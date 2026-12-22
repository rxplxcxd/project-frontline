/**
 * Maps every library asset to one of the eleven categories of the content directive.
 * Order matters: the first rule that matches wins. Rules see the source's group and the title.
 */
export const CATEGORIES = {
  architecture: { title: 'Environment and architecture', target: 250 },
  furniture: { title: 'Furniture and interior', target: 180 },
  industrial: { title: 'Industrial and warehouse', target: 130 },
  household: { title: 'Household and everyday', target: 150 },
  vehicles: { title: 'Vehicles and transport', target: 100 },
  weapons: { title: 'Weapons and components', target: 120 },
  gear: { title: 'Character equipment', target: 100 },
  nature: { title: 'Nature and vegetation', target: 150 },
  loot: { title: 'Loot and consumables', target: 120 },
  infrastructure: { title: 'Infrastructure and street', target: 100 },
  props: { title: 'Miscellaneous gameplay props', target: 100 },
};

const RULES = [
  // Sketchfab groups are already clean
  ['weapons', /^(weapon|optic|muzzle)$/],
  ['vehicles', /^vehicle$/],
  ['gear', /^gear$/, /radio|receiver/, 'props'],
  ['gear', /^gear$/],
  // Poly Haven's own hierarchy
  ['nature', /^Nature/],
  ['weapons', /^Weapons/],
  ['vehicles', /^Vehicles & Transport\/(Road|Parts)/],
  ['infrastructure', /^Vehicles & Transport\/Watercraft\/Buoys/],
  ['vehicles', /^Vehicles & Transport/],
  ['gear', /^Apparel & Personal Items\/(Clothing|Headwear|Bags)/],
  ['loot', /^Apparel & Personal Items\/Mobility & Medical\/Medical/],
  ['household', /^Apparel/],
  ['architecture', /^Architecture/],
  ['loot', /^Food & Kitchen\/(Drinks|Packaged|Prepared|Produce)/],
  ['household', /^Food & Kitchen/],
  ['loot', /^Containers & Storage\/(Cans|Tanks)/],
  ['nature', /^Containers & Storage\/Boxes & Crates\/Planter/],
  ['industrial', /^Containers & Storage/],
  ['furniture', /^(Furniture|Decor & Art|Lighting\/(Ceiling|Floor|Wall))/],
  ['infrastructure', /^Lighting\/Street|^Industrial & Infrastructure/],
  ['household', /^Lighting/],
  ['household', /^(Electronics|Leisure|Office)/],
  ['props', /^Tools & Equipment\/Hand Tools/],
  ['industrial', /^Tools & Equipment\/(Power|Workshop)/],
  ['props', /^Tools/],
  // 3dassets.dev themes: the title decides
  ['weapons', /^weapons$/],
  ['vehicles', /^(vehicles|airport)$/, /pad|store|drums|mast|board|table|racking|reel|stand|ground power/i, 'infrastructure'],
  ['vehicles', /^(vehicles|airport|rail)$/],
  ['vehicles', /./, /^(?!.*(charging point|dump pocket|pallet truck|on a cradle|boat hoist)).*\b(boat|yacht|cruiser|tug\b|bowrider|hydroplane|truck|van\b|excavator|bulldozer|loader|tractor|harvester|telehandler|snowcat|snowmobile|quad bike|sedan|suv|pickup|forklift|tracked jaw crusher|screening plant|crawler crane|lorry trailer|tanker|baler|tedder|seed drill|boom sprayer|cultivator|towable|jet sprint)/i],
  ['nature', /./, /cairn|rubble pile|feed pile|split log/i],
  ['loot', /^loot$/, /pack|bag|case|cover|carrier|rucksack|satchel|pouch|organizer|sack/i, 'gear'],
  ['loot', /^loot$/],
  ['loot', /^shop$/, /punnet|carrot|potato|basil|kale|pineapple|onion|cauliflower|grape|lettuce|broccoli|cabbage|melon|tomato|mince|sweetcorn|asparagus|radish|biscuit|multipack/i],
  ['loot', /^clinic$/, /ampoule|gauze|splint|cuff|first aid|dressing tin|forceps|shears|adhesive|trauma|syringe|tourniquet|saline|iv bag|stethoscope|instrument tray|medicine/i],
  ['props', /^(police|vault|military|camp)$/, /crate|case|briefcase|beacon|recorder|board|sled|sandbag|barrel|drum|pallet|safe|cash|gold|drone|telephone|chess|typewriter|keyboard|tray|rope|axe|screw|expedition|oxygen|tyre|scraper|map|harness|cooler|straps|lockbox|supply/i],
  ['architecture', /^(military|camp|harbour|farm|street|factory)$/, /tower|tent|shelter|hut|cabin|kiosk|canopy|shed|mast|office|lean|vestibule|wheelhouse|laboratory|booth|bridge|gate|tarp|windbreak|screen$|fence|gantry/i],
  ['furniture', /^(office|hotel|restaurant)$/, /armchair|sofa|stool/i],
  ['household', /^office$/, /video bar/i],
  ['architecture', /^(shop|office|restaurant|hotel|home|control|warehouse|lab|clinic)$/, /partition|lobby|kiosk|alcove|lift car|speedgate|gate|fence|pillar|counter|bar|reception|turnstile|gantry|curtain|slatwall|divider|booth|fume cupboard|hatch|cage|canopy|shower|bath\b|wc\b|vanity|basin|radiator|sink|kitchen/i],
  ['infrastructure', /^street$/],
  ['industrial', /^(factory|control|construction|warehouse|harbour|garage|farm)$/],
  ['household', /^(home|restaurant)$/, /fridge|cooker|washer|dryer|dishwasher|hamper|bin|fan|steamer|hob|oven|grinder|espresso|coffee|trolley|bottle|kettle|crate|font|basket|cutlery|warmer|conditioner|picker/i],
  ['furniture', /^(home|restaurant|office|hotel|shop|police|clinic|lab|military|camp|vault)$/, /chair|sofa|table|desk|bed|bench|shelf|shelving|cabinet|locker|cot|bunk|rack|stool|armchair|settle|lounger|sideboard|cupboard|cupboard|booth|wardrobe|stand|station|island|unit|workstation|pedestal|couch|trolley|rail/i],
  ['household', /^(home|restaurant|office|hotel|shop|clinic|lab|camp)$/],
  ['props', /./],
];

export function categoryOf(a) {
  for (const [cat, group, title, other] of RULES) {
    if (!group.test(a.group)) continue;
    if (!title) return cat;
    if (title.test(a.title)) return other ?? cat;
  }
  return 'props';
}
