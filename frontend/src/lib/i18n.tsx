"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Lang = "en" | "am" | "om";

export const LANG_LABELS: Record<Lang, string> = {
  en: "English",
  am: "አማርኛ",
  om: "Afaan Oromoo",
};

const DICT: Record<Lang, Record<string, string>> = {
  en: {
    // Nav
    nav_dashboard: "Dashboard & Graphs",
    nav_pos: "Fast POS",
    nav_inventory: "Inventory & Stock",
    nav_credit: "Credit & Vendors",
    nav_operations: "Shift Close & Audit",
    nav_team: "Settings › Team",
    nav_security: "Security & Devices",
    nav_billing: "Plans & Billing",
    sign_out: "Sign Out",
    grace_banner: "Read-Only Grace Period: Your subscription payment is overdue. You can still view reports, but new sales & edits are paused.",
    renew_sub: "Renew Subscription",

    // Onboarding / Auth
    hero_title: "Fast POS, Smart Stock & Problem-Detection ERP for Small Shops.",
    hero_sub: "Built for grocery stores, mini-markets, pharmacies, and hardware shops. Start with pre-loaded items like oil, wheat, and sugar—never a blank screen.",
    launch_demo: "1-Click Launch Demo Grocery Shop (ETB)",
    create_shop: "Create Your Shop",
    sign_in: "Sign In",
    shop_name: "Shop Name",
    currency: "Currency",
    choose_template: "Choose Business-Type Starter Template",
    owner_name: "Owner Name",
    email: "Email",
    manager_pin: "Manager PIN",
    password: "Password",
    sub_plan: "Subscription Plan",
    create_btn: "Create Shop & Open Dashboard",

    // Dashboard
    dash_title: "Shop Command Center & Analytics",
    dash_sub: "Revenue, profit margins, category performance, peak hours, stock health, and cash variance.",
    weekly: "Weekly",
    monthly: "Monthly",
    yearly: "Yearly",
    custom: "Custom",
    kpi_revenue: "Period Revenue",
    kpi_profit: "Gross Profit",
    kpi_margin: "Gross Margin",
    kpi_inv_val: "Inventory Retail Value",
    kpi_credit: "Customer Credit (Udhar)",
    kpi_vendor: "Vendor Payables",
    chart_cmp: "Period Comparison",
    chart_rev_prof: "Revenue vs. Gross Profit",
    chart_cat: "Sales by Category (Last 30 Days)",
    chart_pm: "Payment Methods Mix (Last 30 Days)",
    chart_weekday: "Busiest Days of the Week",
    chart_hours: "Peak Shop Hours (07:00 – 21:00)",
    chart_top_prod: "Top Profit Products (Last 30 Days)",
    chart_cash_var: "Cash Variance Trend (Shift Closes)",
    alert_stock: "Stock Health & Expiry Alerts",
    alert_dead: "Dead Stock & Margin Traps",

    // POS
    pos_search: "Scan barcode, SKU, or search product (e.g., oil, wheat)...",
    pos_add_item: "+ Add Item",
    pos_checkout: "Current Checkout",
    pos_payment: "Payment Method",
    pos_discount: "Discount",
    pos_total: "Total",
    pos_complete: "Complete Sale",
    pos_recent: "Recent Sales",
    pm_cash: "Cash",
    pm_telebirr: "Telebirr / Mobile Money",
    pm_bank: "Bank Transfer",
    pm_credit: "Customer Credit (Udhar)",

    // Inventory
    inv_title: "Products & Stock Ledger",
    inv_sub: "Tap price or stock to edit inline, import CSVs, or archive items without losing history.",
    inv_starter: "Starter List",
    inv_bulk: "Bulk CSV Import",
    inv_tab_active: "Active",
    inv_tab_archived: "Archived Items",
    inv_tab_ledger: "Stock Ledger",

    // Team
    team_title: "Settings › Team & Access Control",
    team_sub: "Manage per-shop roles, permissions, and active sessions.",
    team_invite: "+ Invite User",
    team_add_shop: "+ Add Shop",
    role_owner: "Owner",
    role_manager: "Manager",
    role_cashier: "Cashier",
    status_active: "Active",
    status_suspended: "Suspended",
  },
  am: {
    // Nav
    nav_dashboard: "ዳሽቦርድ እና ግራፎች",
    nav_pos: "ፈጣን ሽያጭ (POS)",
    nav_inventory: "ዕቃዎች እና ክምችት",
    nav_credit: "ብድር እና አቅራቢዎች",
    nav_operations: "የፈረቃ መዝጊያ እና ኦዲት",
    nav_team: "ቅንብሮች › ቡድን",
    nav_security: "ደህንነት እና መሳሪያዎች",
    nav_billing: "ዕቅዶች እና ክፍያ",
    sign_out: "ውጣ",
    grace_banner: "የማንበብ ብቻ የእፎይታ ጊዜ፡ የደንበኝነት ምዝገባ ክፍያዎ ዘግይቷል። ሪፖርቶችን ማየት ይችላሉ፣ ግን አዲስ ሽያጭ ቆሟል።",
    renew_sub: "ምዝገባ ያድሱ",

    // Onboarding / Auth
    hero_title: "ለትናንሽ ሱቆች ፈጣን ሽያጭ፣ ብልህ ክምችት እና የችግር መለያ ERP።",
    hero_sub: "ለግሮሰሪዎች፣ ሚኒ-ማርኬቶች፣ ፋርማሲዎች እና ሃርድዌር ሱቆች የተዘጋጀ። እንደ ዘይት፣ ስንዴ እና ስኳር ባሉ ዕቃዎች ወዲያውኑ ይጀምሩ።",
    launch_demo: "በ1 ጠቅታ የሙከራ ሱቅ ክፈት (ETB)",
    create_shop: "ሱቅዎን ይፍጠሩ",
    sign_in: "ይግቡ",
    shop_name: "የሱቅ ስም",
    currency: "ምንዛሬ",
    choose_template: "የንግድ ዓይነት መነሻ አብነት ይምረጡ",
    owner_name: "የባለቤት ስም",
    email: "ኢሜይል",
    manager_pin: "የአስተዳዳሪ PIN",
    password: "የይለፍ ቃል",
    sub_plan: "የደንበኝነት ዕቅድ",
    create_btn: "ሱቅ ፍጠር እና ዳሽቦርድ ክፈት",

    // Dashboard
    dash_title: "የሱቅ መቆጣጠሪያ እና ትንታኔ",
    dash_sub: "ገቢ፣ የትርፍ ህዳግ፣ የምድብ አፈጻጸም፣ ከፍተኛ ሰዓታት፣ የክምችት ጤና እና የገንዘብ ልዩነት።",
    weekly: "ሳምንታዊ",
    monthly: "ወርሃዊ",
    yearly: "ዓመታዊ",
    custom: "ብጁ",
    kpi_revenue: "የጊዜ ገቢ",
    kpi_profit: "ጠቅላላ ትርፍ",
    kpi_margin: "የትርፍ መቶኛ",
    kpi_inv_val: "የክምችት ሽያጭ ዋጋ",
    kpi_credit: "የደንበኞች ብድር (ዱቤ)",
    kpi_vendor: "ለአቅራቢዎች የሚከፈል",
    chart_cmp: "የጊዜ ንጽጽር",
    chart_rev_prof: "ገቢ ከጠቅላላ ትርፍ ጋር",
    chart_cat: "ሽያጭ በምድብ (ያለፉት 30 ቀናት)",
    chart_pm: "የክፍያ ዘዴዎች (ያለፉት 30 ቀናት)",
    chart_weekday: "በጣም የተጨናነቁ የሳምንቱ ቀናት",
    chart_hours: "ከፍተኛ የሱቅ ሰዓታት (07:00 – 21:00)",
    chart_top_prod: "ከፍተኛ ትርፍ ያላቸው ዕቃዎች",
    chart_cash_var: "የገንዘብ ልዩነት (የፈረቃ መዝጊያ)",
    alert_stock: "የክምችት ማነስ እና የጊዜ ማብቂያ ማንቂያዎች",
    alert_dead: "ያልተሸጡ ዕቃዎች እና ዝቅተኛ ትርፍ",

    // POS
    pos_search: "ባርኮድ፣ SKU ወይም የዕቃ ስም ይፈልጉ (ለምሳሌ ዘይት፣ ስንዴ)...",
    pos_add_item: "+ ዕቃ ጨምር",
    pos_checkout: "የአሁኑ ሽያጭ",
    pos_payment: "የክፍያ ዘዴ",
    pos_discount: "ቅናሽ",
    pos_total: "ጠቅላላ",
    pos_complete: "ሽያጭ አጠናቅቅ",
    pos_recent: "የቅርብ ጊዜ ሽያጮች",
    pm_cash: "ጥሬ ገንዘብ",
    pm_telebirr: "ቴሌብር / ሞባይል ገንዘብ",
    pm_bank: "የባንክ ዝውውር",
    pm_credit: "የደንበኛ ብድር (ዱቤ)",

    // Inventory
    inv_title: "ዕቃዎች እና የክምችት መዝገብ",
    inv_sub: "ዋጋ ወይም ክምችት ላይ በመጫን ያስተካክሉ፣ CSV ያስገቡ ወይም ታሪክ ሳያጠፉ ያስቀምጡ።",
    inv_starter: "መነሻ ዝርዝር",
    inv_bulk: "በCSV በብዛት አስገባ",
    inv_tab_active: "ንቁ ዕቃዎች",
    inv_tab_archived: "የተቀመጡ (Archived)",
    inv_tab_ledger: "የክምችት እንቅስቃሴ",

    // Team
    team_title: "ቅንብሮች › ቡድን እና የመዳረሻ ቁጥጥር",
    team_sub: "በየሱቁ ሚናዎችን፣ ፈቃዶችን እና ንቁ ክፍለ-ጊዜዎችን ያስተዳድሩ።",
    team_invite: "+ ተጠቃሚ ጋብዝ",
    team_add_shop: "+ ሱቅ ጨምር",
    role_owner: "ባለቤት",
    role_manager: "አስተዳዳሪ",
    role_cashier: "ገንዘብ ተቀባይ",
    status_active: "ንቁ",
    status_suspended: "የታገደ",
  },
  om: {
    // Nav
    nav_dashboard: "Daashboordii fi Giraafota",
    nav_pos: "Gurgurtaa Saffisaa (POS)",
    nav_inventory: "Meeshaalee fi Kuusaa",
    nav_credit: "Liqii fi Dhiyeessitoota",
    nav_operations: "Cufinsa Shifitii fi Odiitii",
    nav_team: "Qindaa'ina › Garee",
    nav_security: "Nageenyaa fi Meeshaalee",
    nav_billing: "Karoora fi Kaffaltii",
    sign_out: "Ba'i",
    grace_banner: "Yeroo Eegumsaa Dubbisa Qofa: Kaffaltiin keessan tureera. Gabaasa ilaaluu ni dandeessu, garuu gurgurtaan haaraan dhaabbateera.",
    renew_sub: "Haaromsi",

    // Onboarding / Auth
    hero_title: "ERP Gurgurtaa Saffisaa, Kuusaa Qaroowaa fi Rakkoo Adda Baasu Suuqii Xixiqqoof.",
    hero_sub: "Suuqii nyaataa, miinii-maarkeetii, faarmaasii fi meeshaa ijaarsaaf qophaa'e. Zayita, qamadii fi shukkaaraan battalumatti jalqabi.",
    launch_demo: "Suuqii Yaalii 1-Tuqaatiin Bani (ETB)",
    create_shop: "Suuqii Kee Uumi",
    sign_in: "Seeni",
    shop_name: "Maqaa Suuqii",
    currency: "Maallaqa",
    choose_template: "Unka Jalqabaa Gosa Daldalaa Filadhu",
    owner_name: "Maqaa Abbaa Qabeenyaa",
    email: "Imeelii",
    manager_pin: "PIN Gaggeessaa",
    password: "Jecha Darbii",
    sub_plan: "Karoora Galmee",
    create_btn: "Suuqii Uumiitii Daashboordii Bani",

    // Dashboard
    dash_title: "Wiirtuu To'annoo fi Xiinxala Suuqii",
    dash_sub: "Galii, bu'aa, raawwii gosa meeshaa, sa'aatii hojii olaanaa, fayyaa kuusaa fi garaagarummaa maallaqaa.",
    weekly: "Torbanii",
    monthly: "Ji'aa",
    yearly: "Waggaa",
    custom: "Kan Filatame",
    kpi_revenue: "Galii Yeroo",
    kpi_profit: "Bu'aa Waliigalaa",
    kpi_margin: "Dhibbeentaa Bu'aa",
    kpi_inv_val: "Gatii Gurgurtaa Kuusaa",
    kpi_credit: "Liqii Maamiltootaa",
    kpi_vendor: "Kaffaltii Dhiyeessitootaa",
    chart_cmp: "Walbira Qabinsa Yeroo",
    chart_rev_prof: "Galii fi Bu'aa Waliigalaa",
    chart_cat: "Gurgurtaa Gosaan (Guyyoota 30 Darban)",
    chart_pm: "Mala Kaffaltii (Guyyoota 30 Darban)",
    chart_weekday: "Guyyoota Torbanii Hojii Hedduu",
    chart_hours: "Sa'aatii Suuqii Olaanaa (07:00 – 21:00)",
    chart_top_prod: "Meeshaalee Bu'aa Olaanaa Qaban",
    chart_cash_var: "Garaagarummaa Maallaqaa (Cufinsa Shifitii)",
    alert_stock: "Akeekkachiisa Kuusaa Xiqqaa fi Yeroo Darbuu",
    alert_dead: "Meeshaalee Hin Gurguramnee fi Bu'aa Xiqqaa",

    // POS
    pos_search: "Baarkoodii, SKU ykn maqaa meeshaa barbaadi (fkn, zayita, qamadii)...",
    pos_add_item: "+ Meeshaa Dabali",
    pos_checkout: "Kaffaltii Ammaa",
    pos_payment: "Mala Kaffaltii",
    pos_discount: "Hir'ifama",
    pos_total: "Waliigala",
    pos_complete: "Gurgurtaa Xumuri",
    pos_recent: "Gurgurtaa Dhihoo",
    pm_cash: "Maallaqa Harkaa",
    pm_telebirr: "Telebirr / Maallaqa Mobaayilaa",
    pm_bank: "Dabarsa Baankii",
    pm_credit: "Liqii Maamilaa",

    // Inventory
    inv_title: "Meeshaalee fi Galmee Kuusaa",
    inv_sub: "Gatii ykn kuusaa tuquun sirreessi, CSV galchi, ykn seenaa osoo hin balleessin olkaa'i.",
    inv_starter: "Tarree Jalqabaa",
    inv_bulk: "CSVn Hedduu Galchi",
    inv_tab_active: "Hojii Irra Jiran",
    inv_tab_archived: "Olkaa'aman (Archived)",
    inv_tab_ledger: "Sochii Kuusaa",

    // Team
    team_title: "Qindaa'ina › Garee fi To'annoo Seensaa",
    team_sub: "Gahee, hayyamaa fi yeroo seensaa suuqii tokkoon tokkoon bulchi.",
    team_invite: "+ Fayyadamaa Afeeri",
    team_add_shop: "+ Suuqii Dabali",
    role_owner: "Abbaa Qabeenyaa",
    role_manager: "Gaggeessaa",
    role_cashier: "Kaffalaa / Kaashiyeerii",
    status_active: "Hojii Irra",
    status_suspended: "Dhorkame",
  },
};

interface I18nContextType {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextType>({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("shoppulse_lang") as Lang | null;
    if (saved && (saved === "en" || saved === "am" || saved === "om")) {
      setLangState(saved);
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("shoppulse_lang", l);
  };

  const t = (key: string) => DICT[lang][key] || DICT.en[key] || key;

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div
      className={`inline-flex rounded-lg p-0.5 text-[11px] font-semibold ${
        dark ? "bg-slate-800 text-slate-300" : "bg-white/15 text-white border border-white/20"
      }`}
    >
      {(["en", "am", "om"] as Lang[]).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          className={`px-2 py-1 rounded-md transition ${
            lang === code
              ? "bg-indigo-600 text-white shadow-sm"
              : dark
              ? "hover:text-white"
              : "hover:bg-white/10"
          }`}
        >
          {code === "en" ? "EN" : code === "am" ? "አማ" : "OM"}
        </button>
      ))}
    </div>
  );
}
