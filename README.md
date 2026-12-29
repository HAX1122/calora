# Calora — كالورا | Precision AI Nutrition & Jeddah Dining Platform

**Calora** is a production-grade, mobile-first, bilingual (**Arabic RTL / English LTR**) calorie counting and nutrition intelligence web application & PWA tailored for **Saudi Arabia**, with a dedicated focus on **Jeddah's restaurant ecosystem**.

---

## Core Architecture & Implemented Features

1. **Obsidian & Electric Lime iOS-Grade UI/UX (Mobile-First 320px+ & PWA)**
   - Dark Obsidian Charcoal & Light mode, `IBM Plex Sans Arabic`, smooth Framer Motion transitions, bottom mobile navigation bar with centered Quick-Add `+` CTA, offline Service Worker caching (`public/sw.js`), and installable PWA (`public/manifest.json`).
   - Dedicated macro colors (Protein Cyan, Carbs Amber, Fat Rose, Fiber Emerald, Water Azure) and tabular numerals (`tabular-nums`).

2. **Scientific Profile & Clinical Guardrails (`/onboarding`, `/auth`)**
   - Captures all 13 user inputs (name, age, sex, height, weight, target weight, activity level, workout days, goal type, favorite/disliked foods, allergies, diet style, SAR budget, daily meals).
   - Computes **BMR, TDEE, BMI (when appropriate), Calories, Protein, Carbs, Fat, Fiber, and Water** via **Mifflin-St Jeor (1990)** and **Katch-McArdle**, showing formulas & scientific citations with manual override support.
   - Built-in clinical guardrails protect minors (<18), pregnant/breastfeeding users, and users with medical conditions from unsafe deficits and never prescribe automated therapeutic diets.

3. **Deterministic High-Precision Nutrition Engine (`src/lib/nutrition/calculator.ts`)**
   - Formula: `Nutrient = Weight (g) × Nutrient_per_100g ÷ 100`.
   - **Never treats missing nutrition values as zero** (strict `null` preservation).
   - Supports **12 units** (`g`, `kg`, `ml`, `l`, `piece`, `slice`, `cup`, `tbsp`, `tsp`, `serving`, `half_serving`, `quarter_serving`) with food-specific conversion weights (`food_portions`).
   - Distinguishes **raw vs cooked**, **bone-in vs boneless**, **undrained vs drained**, and **pan oil used vs actually absorbed**.
   - Transparent reliability badges: `official_verified`, `calculated_verified`, `estimated`, `unavailable`.

4. **AI Constraint Optimizer — «وش آكل؟» (`/what-to-eat`)**
   - Mathematical Constraint Optimization (`src/lib/optimizer/meal-optimizer.ts`) generating **3 distinct recipes** within remaining daily calories, prioritizing protein and soon-to-expire fridge items while strictly respecting available pantry stock and allergen exclusions.
   - Interactive controls: Boost Protein, Lower Fat, More Satiety, No Oil, No Cook, Lower Cost, Swap Ingredient, Another Suggestion, **live auto-rebalancing gram sliders**, Add to Day (with fridge auto-deduction), and Save Recipe.

5. **Jeddah Restaurants Guide (`/restaurants`) & «وش أطلب اليوم؟» (`/what-to-order`)**
   - Covers real Jeddah categories (Healthy, Broast, Shawarma, Burger, Mandi & Kabsa, Popular/Shaabi, Local, Global, Pizza, Asian, Cafes, Juices, Bakery/Sweets, Cloud Kitchens) with real Jeddah district coordinates, interactive Jeddah map, opt-in distance calculation, 9 smart filters, side-by-side meal comparison, live meal customizer (portion fraction, sauces, drinks, fries, removals), smart order swaps (before/after SAR & kcal), and user submission modal for missing restaurants/menu photos.

6. **Smart Fridge («ثلاجتي» `/pantry`), Logger (`/log`), Weekly Planner (`/planner`), Analytics (`/analytics`), & Admin Console (`/admin`)**
   - Conversational & Voice Saudi Arabic logging, Camera Dish Recognition (±15% disclaimer), Nutrition Label OCR, Barcode Lookup (Saudi market + live Open Food Facts), Family Pot Splitter, Automatic Shopping Lists, Weekly/Daily/Extended Planner with PDF export, Recharts Progress Analytics, CSV/JSON Export, Account Deletion, and RBAC-protected Admin Dashboard with Excel/CSV staging imports & Google Places Jeddah sync.

---

## Local Setup & Running

### Prerequisites
- **Node.js 22.5+** (tested on Node v26.15.0; uses built-in `node:sqlite` for zero-setup local relational persistence)

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Configuration
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

### 3. Run Automated Nutrition & Optimizer Tests
```bash
npm test
```

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

- **Local Default User**: `demo@calora.sa` / `CaloraDemo#2026`
- **Local Admin Account (`/admin`)**: `admin@calora.sa` / `CaloraAdmin#2026`

---

## Production Deployment (Supabase PostgreSQL + Vercel)

1. Create a Supabase project and run the complete SQL migrations in order:
   - `supabase/migrations/001_initial_schema.sql` (all 23+ normalized tables & indexes)
   - `supabase/migrations/002_rls_policies.sql` (Row Level Security policies across every table)
2. Set the following server-side environment variables in your hosting provider (Vercel / Railway / Fly.io):

| Environment Variable | Required? | Purpose |
|---|---|---|
| `CALORA_SESSION_SECRET` | **Required (Prod)** | 32+ char secret for signing HTTP-only JWT session cookies |
| `NEXT_PUBLIC_SUPABASE_URL` | Production Cloud DB | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production Cloud DB | Supabase public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Production Cloud DB | Server-only admin client key |
| `USDA_FDC_API_KEY` | Optional (falls back to `DEMO_KEY`) | Live USDA FoodData Central search & import |
| `GOOGLE_PLACES_API_KEY` | Optional | Live Jeddah restaurant & branch discovery in `/admin` (never invents calories) |
| `GEMINI_API_KEY` | Optional | Enhanced AI Vision dish recognition (opt-in consent required; math remains deterministic) |

> **Honesty Note**: Without `GOOGLE_PLACES_API_KEY` or `GEMINI_API_KEY`, those specific external cloud APIs cleanly report their unconfigured state rather than simulating fake results; all local database features, deterministic math, constraint optimization, USDA FDC (`DEMO_KEY`), and Open Food Facts barcode lookup work immediately out of the box.
