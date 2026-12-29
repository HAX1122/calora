import { getDb } from "../src/lib/db/sqlite";

const db = getDb();
const foods = db.prepare("SELECT COUNT(*) as c FROM foods").get() as { c: number };
const restaurants = db.prepare("SELECT COUNT(*) as c FROM restaurants").get() as { c: number };
const menuItems = db.prepare("SELECT COUNT(*) as c FROM menu_items").get() as { c: number };

console.log(
  `Calora DB ready -> ${foods.c} verified foods, ${restaurants.c} Jeddah restaurants, ${menuItems.c} menu items.`
);
