"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type LanguageCode = "en" | "rw" | "fr" | "sw";

export type LanguageInfo = {
  code: LanguageCode;
  /** Name in the language itself. */
  label: string;
  short: string;
  flag: string;
};

export const LANGUAGES: LanguageInfo[] = [
  { code: "en", label: "English", short: "EN", flag: "🇬🇧" },
  { code: "rw", label: "Ikinyarwanda", short: "RW", flag: "🇷🇼" },
  { code: "fr", label: "Français", short: "FR", flag: "🇫🇷" },
  { code: "sw", label: "Kiswahili", short: "SW", flag: "🇹🇿" },
];

const en = {
  // Navigation
  "nav.home": "Home",
  "nav.cars": "Cars",
  "nav.sell": "Sell",
  "nav.messages": "Messages",
  "nav.settings": "Settings",

  // Home
  "home.hero1": "Find Your",
  "home.hero2": "Next Car",
  "home.tagline1": "Drive Your Dream",
  "home.tagline2": "in Kigali",
  "home.browse": "Browse Cars",
  "home.searchPlaceholder": "Search for cars...",
  "home.searchAria": "Search for cars",
  "home.search": "Search",
  "home.newCars": "New Cars",
  "home.usedCars": "Used Cars",
  "home.moreFilters": "More Filters",
  "home.favorites": "Favorites",
  "home.heroAlt": "Featured car in Kigali",
  "home.offline": "Showing showroom examples — the API is offline",
  "home.featured": "Featured Cars",
  "home.seeAll": "See All",
  "home.viewDetails": "View Details",
  "home.available": "Available Cars",
  "home.whyChoose": "Why Choose KIGALI CAR'S TRADE?",
  "home.trust1": "Trusted\nDealership",
  "home.trust2": "Fair Prices",
  "home.trust3": "24/7 Support",
  "home.trust4": "Kigali, Rwanda",
  "home.sellTitle": "Sell Your Car Easily!",
  "home.sellSubtitle": "Reach more buyers in Kigali",
  "home.postCar": "Post Your Car",
  "home.notificationsAria": "Notifications",
  "home.accountAria": "Account",
  "home.showImage": "Show hero image {n}",
  "home.showCar": "Show {car}",

  // Cars list
  "cars.title": "All Cars",
  "cars.mineTitle": "My Listings",
  "cars.tagline1": "Discover the best cars",
  "cars.tagline2": "in Kigali",
  "cars.searchPlaceholder": "Search cars by brand, model...",
  "cars.searchAria": "Search cars",
  "cars.search": "Search",
  "cars.all": "All",
  "cars.new": "New",
  "cars.used": "Used",
  "cars.price": "Price",
  "cars.saveSearch": "Save search",
  "cars.offline": "Showing showroom examples — the API is offline",
  "cars.noMatch": "No cars match your search",
  "cars.tryDifferent": "Try a different brand or clear the filters.",
  "cars.clearFilters": "Clear filters",
  "cars.nextPage": "Next page",
  "cars.filtersTitle": "Search Filters",
  "cars.closeFilters": "Close filters",
  "cars.priceRange": "Price Range",
  "cars.year": "Year",
  "cars.fuelType": "Fuel Type",
  "cars.location": "Location",
  "cars.anyYear": "Any Year",
  "cars.anyFuel": "Any Fuel",
  "cars.anyLocation": "Any location",
  "cars.applyFilters": "Apply Filters",
  "cars.popular": "Popular Filters",
  "cars.saveSearchTitle": "Save this search",
  "cars.saveSearchBody": "We'll notify you when a matching car is listed.",
  "cars.searchName": "Search name",
  "cars.cancel": "Cancel",
  "cars.save": "Save",
  "cars.filterFirst": "Apply at least one filter first, then save it.",
  "cars.giveName": "Give this search a name.",
  "cars.savedNote": "Saved — you'll be notified when a matching car is listed.",
  "cars.saveFailed": "Could not save this search",
  "cars.under": "Under {price}",
  "cars.maxPrice": "Maximum price",
  "cars.accountAria": "Account",
  "cars.searchIcon": "Search",

  // Car card / not interested
  "car.new": "New",
  "car.used": "Used",
  "car.viewDetails": "View Details",
  "car.more": "More",
  "car.less": "Less",
  "car.notInterested": "Not interested",
  "car.notInterestedIn": "Not interested in {car}",
  "car.whyTitle": "Why don't you like this car?",
  "car.whyBody": "Write why you don't want this car — it moves to your Not interested list.",
  "car.orReason": "Or type your own reason...",
  "car.reasonLabel": "Reason",
  "car.close": "Close",
  "car.keep": "Keep it",
  "car.remove": "Remove car",
  "car.saveFailed": "Could not save that. Please try again.",
  "car.reason.expensive": "Too expensive",
  "car.reason.old": "Too old",
  "car.reason.far": "Far from me",
  "car.reason.sold": "Already sold",
  "car.reason.style": "Not my style",

  // Filters panel
  "filters.title": "More Filters",
  "filters.clear": "Clear",
  "filters.priceRange": "Price Range",
  "filters.year": "Year",
  "filters.fuelType": "Fuel Type",
  "filters.location": "Location",
  "filters.apply": "Apply Filters",
  "filters.popular": "Popular Filters",

  // Settings
  "settings.title": "Settings",
  "settings.back": "Back",
  "settings.intro": "Changes apply immediately.",
  "settings.language": "Language",
  "settings.languageHint": "Choose the language of the website",
  "settings.currency": "Default currency",
  "settings.currencyHint": "Prices across the site are shown in this currency",
  "settings.notifications": "Notifications",
  "settings.notificationsHint": "Choose what you want to hear about",
  "settings.newCars": "New cars",
  "settings.newCarsHint": "Get notified when a new car is listed",
  "settings.localHint": "Saved on this device. Sign in to receive alerts.",
  "settings.syncedHint": "Alerts are sent to your account.",
  "settings.savedPrefs": "Preferences saved",
  "settings.saveFailed": "Could not save preferences",
  "settings.account": "Account & profile",
  "settings.accountHint": "Manage your profile, listings and security",
  "settings.signIn": "Sign in",
} as const;

export type MessageKey = keyof typeof en;

type Dictionary = Record<MessageKey, string>;

const rw: Dictionary = {
  "nav.home": "Ahabanza",
  "nav.cars": "Imodoka",
  "nav.sell": "Gurisha",
  "nav.messages": "Ubutumwa",
  "nav.settings": "Igenamiterere",

  "home.hero1": "Shaka",
  "home.hero2": "Imodoka Ikurikira",
  "home.tagline1": "Genda mu nzozi zawe",
  "home.tagline2": "i Kigali",
  "home.browse": "Reba Imodoka",
  "home.searchPlaceholder": "Shakisha imodoka...",
  "home.searchAria": "Shakisha imodoka",
  "home.search": "Shakisha",
  "home.newCars": "Imodoka Nshya",
  "home.usedCars": "Imodoka Zakoreshejwe",
  "home.moreFilters": "Ibyunguruzo Byinshi",
  "home.favorites": "Ibyakunzwe",
  "home.heroAlt": "Imodoka iranga i Kigali",
  "home.offline": "Turereka ingero z'ububiko — API ntihari",
  "home.featured": "Imodoka Ziranga",
  "home.seeAll": "Reba Zose",
  "home.viewDetails": "Reba Birambuye",
  "home.available": "Imodoka Zihari",
  "home.whyChoose": "Kuki wahitamo KIGALI CAR'S TRADE?",
  "home.trust1": "Iduka\nRyizewe",
  "home.trust2": "Ibiciro Byiza",
  "home.trust3": "Ubufasha 24/7",
  "home.trust4": "Kigali, u Rwanda",
  "home.sellTitle": "Gurisha Imodoka Yawe Byoroshye!",
  "home.sellSubtitle": "Gera ku baguzi benshi i Kigali",
  "home.postCar": "Tangaza Imodoka Yawe",
  "home.notificationsAria": "Imenyesha",
  "home.accountAria": "Konti",
  "home.showImage": "Reba ifoto {n}",
  "home.showCar": "Reba {car}",

  "cars.title": "Imodoka Zose",
  "cars.mineTitle": "Ibyanjye Natangaje",
  "cars.tagline1": "Menya imodoka nziza",
  "cars.tagline2": "i Kigali",
  "cars.searchPlaceholder": "Shakisha ku bwoko, modoka...",
  "cars.searchAria": "Shakisha imodoka",
  "cars.search": "Shakisha",
  "cars.all": "Zose",
  "cars.new": "Nshya",
  "cars.used": "Zakoreshejwe",
  "cars.price": "Igiciro",
  "cars.saveSearch": "Bika ishakiro",
  "cars.offline": "Turereka ingero z'ububiko — API ntihari",
  "cars.noMatch": "Nta modoka ihuye n'ibyo ushaka",
  "cars.tryDifferent": "Gerageza ubundi bwoko cyangwa usibe ibyunguruzo.",
  "cars.clearFilters": "Siba ibyunguruzo",
  "cars.nextPage": "Urupapuro rukurikira",
  "cars.filtersTitle": "Ibyunguruzo byo Gushakisha",
  "cars.closeFilters": "Funga ibyunguruzo",
  "cars.priceRange": "Urwego rw'Igiciro",
  "cars.year": "Umwaka",
  "cars.fuelType": "Ubwoko bwa Lisantere",
  "cars.location": "Aho iherereye",
  "cars.anyYear": "Umwaka Uwuriwo",
  "cars.anyFuel": "Lisantere Iyoyote",
  "cars.anyLocation": "Ahantu hose",
  "cars.applyFilters": "Koresha Ibyunguruzo",
  "cars.popular": "Ibyunguruzo Bikunzwe",
  "cars.saveSearchTitle": "Bika iri shakiro",
  "cars.saveSearchBody": "Tuzakumenyesha iyo imodoka ihuye itangajwe.",
  "cars.searchName": "Izina ry'ishakiro",
  "cars.cancel": "Hagarika",
  "cars.save": "Bika",
  "cars.filterFirst": "Banza ushyireho nibura icyunguruzo kimwe, hanyuma ubike.",
  "cars.giveName": "Ha iri shakiro izina.",
  "cars.savedNote": "Byabitswe — uzamenyeshwa iyo imodoka ihuye itangajwe.",
  "cars.saveFailed": "Ntibyashobotse kubika iri shakiro",
  "cars.under": "Munsi ya {price}",
  "cars.maxPrice": "Igiciro ntarengwa",
  "cars.accountAria": "Konti",
  "cars.searchIcon": "Shakisha",

  "car.new": "Nshya",
  "car.used": "Yakoreshejwe",
  "car.viewDetails": "Reba Birambuye",
  "car.more": "Byinshi",
  "car.less": "Bike",
  "car.notInterested": "Ntibinkundira",
  "car.notInterestedIn": "Ntibinkundira {car}",
  "car.whyTitle": "Kuki utakunda iyi modoka?",
  "car.whyBody": "Andika impamvu utifuza iyi modoka — izajya ku rutonde rwa \"Ntibinkundira\".",
  "car.orReason": "Cyangwa andika impamvu yawe...",
  "car.reasonLabel": "Impamvu",
  "car.close": "Funga",
  "car.keep": "Yigumane",
  "car.remove": "Kuraho imodoka",
  "car.saveFailed": "Ntibyashobotse kubika. Ongera ugerageze.",
  "car.reason.expensive": "Bihenze cyane",
  "car.reason.old": "Bishaje cyane",
  "car.reason.far": "Biri kure yanjye",
  "car.reason.sold": "Byamaze kugurishwa",
  "car.reason.style": "Ntibihuye n'imiterere yanjye",

  "filters.title": "Ibyunguruzo Byinshi",
  "filters.clear": "Siba",
  "filters.priceRange": "Urwego rw'Igiciro",
  "filters.year": "Umwaka",
  "filters.fuelType": "Ubwoko bwa Lisantere",
  "filters.location": "Aho iherereye",
  "filters.apply": "Koresha Ibyunguruzo",
  "filters.popular": "Ibyunguruzo Bikunzwe",

  "settings.title": "Igenamiterere",
  "settings.back": "Subira",
  "settings.intro": "Impinduka zikora ako kanya.",
  "settings.language": "Ururimi",
  "settings.languageHint": "Hitamo ururimi rw'urubuga",
  "settings.currency": "Ifaranga risanzwe",
  "settings.currencyHint": "Ibiciro ku rubuga bigaragara muri iyi faranga",
  "settings.notifications": "Imenyesha",
  "settings.notificationsHint": "Hitamo ibyo ushaka kumenya",
  "settings.newCars": "Imodoka nshya",
  "settings.newCarsHint": "Menyeshwa iyo imodoka nshya itangajwe",
  "settings.localHint": "Byabitswe kuri iyi telefoni. Injira kugira ngo ubone imenyesha.",
  "settings.syncedHint": "Imenyesha ryoherezwa kuri konti yawe.",
  "settings.savedPrefs": "Ibyifuzo byabitswe",
  "settings.saveFailed": "Ntibyashobotse kubika ibyifuzo",
  "settings.account": "Konti n'umwirondoro",
  "settings.accountHint": "Cunga umwirondoro wawe, amatangazo n'umutekano",
  "settings.signIn": "Injira",
};

const fr: Dictionary = {
  "nav.home": "Accueil",
  "nav.cars": "Voitures",
  "nav.sell": "Vendre",
  "nav.messages": "Messages",
  "nav.settings": "Paramètres",

  "home.hero1": "Trouvez votre",
  "home.hero2": "prochaine voiture",
  "home.tagline1": "Conduisez votre rêve",
  "home.tagline2": "à Kigali",
  "home.browse": "Voir les voitures",
  "home.searchPlaceholder": "Rechercher des voitures...",
  "home.searchAria": "Rechercher des voitures",
  "home.search": "Rechercher",
  "home.newCars": "Voitures neuves",
  "home.usedCars": "Voitures d'occasion",
  "home.moreFilters": "Plus de filtres",
  "home.favorites": "Favoris",
  "home.heroAlt": "Voiture en vedette à Kigali",
  "home.offline": "Exemples du showroom — l'API est hors ligne",
  "home.featured": "Voitures en vedette",
  "home.seeAll": "Tout voir",
  "home.viewDetails": "Voir les détails",
  "home.available": "Voitures disponibles",
  "home.whyChoose": "Pourquoi choisir KIGALI CAR'S TRADE ?",
  "home.trust1": "Concession\nde confiance",
  "home.trust2": "Prix équitables",
  "home.trust3": "Assistance 24/7",
  "home.trust4": "Kigali, Rwanda",
  "home.sellTitle": "Vendez votre voiture facilement !",
  "home.sellSubtitle": "Touchez plus d'acheteurs à Kigali",
  "home.postCar": "Publier votre voiture",
  "home.notificationsAria": "Notifications",
  "home.accountAria": "Compte",
  "home.showImage": "Afficher l'image {n}",
  "home.showCar": "Afficher {car}",

  "cars.title": "Toutes les voitures",
  "cars.mineTitle": "Mes annonces",
  "cars.tagline1": "Découvrez les meilleures voitures",
  "cars.tagline2": "à Kigali",
  "cars.searchPlaceholder": "Rechercher par marque, modèle...",
  "cars.searchAria": "Rechercher des voitures",
  "cars.search": "Rechercher",
  "cars.all": "Toutes",
  "cars.new": "Neuves",
  "cars.used": "Occasion",
  "cars.price": "Prix",
  "cars.saveSearch": "Enregistrer la recherche",
  "cars.offline": "Exemples du showroom — l'API est hors ligne",
  "cars.noMatch": "Aucune voiture ne correspond à votre recherche",
  "cars.tryDifferent": "Essayez une autre marque ou effacez les filtres.",
  "cars.clearFilters": "Effacer les filtres",
  "cars.nextPage": "Page suivante",
  "cars.filtersTitle": "Filtres de recherche",
  "cars.closeFilters": "Fermer les filtres",
  "cars.priceRange": "Fourchette de prix",
  "cars.year": "Année",
  "cars.fuelType": "Carburant",
  "cars.location": "Localisation",
  "cars.anyYear": "Toute année",
  "cars.anyFuel": "Tout carburant",
  "cars.anyLocation": "Tout lieu",
  "cars.applyFilters": "Appliquer les filtres",
  "cars.popular": "Filtres populaires",
  "cars.saveSearchTitle": "Enregistrer cette recherche",
  "cars.saveSearchBody": "Nous vous préviendrons quand une voiture correspondante sera publiée.",
  "cars.searchName": "Nom de la recherche",
  "cars.cancel": "Annuler",
  "cars.save": "Enregistrer",
  "cars.filterFirst": "Appliquez au moins un filtre, puis enregistrez-le.",
  "cars.giveName": "Donnez un nom à cette recherche.",
  "cars.savedNote": "Enregistré — vous serez prévenu quand une voiture correspondante sera publiée.",
  "cars.saveFailed": "Impossible d'enregistrer cette recherche",
  "cars.under": "Moins de {price}",
  "cars.maxPrice": "Prix maximum",
  "cars.accountAria": "Compte",
  "cars.searchIcon": "Rechercher",

  "car.new": "Neuve",
  "car.used": "Occasion",
  "car.viewDetails": "Voir les détails",
  "car.more": "Plus",
  "car.less": "Moins",
  "car.notInterested": "Pas intéressé",
  "car.notInterestedIn": "Pas intéressé par {car}",
  "car.whyTitle": "Pourquoi n'aimez-vous pas cette voiture ?",
  "car.whyBody": "Écrivez pourquoi vous ne voulez pas de cette voiture — elle ira dans votre liste « Pas intéressé ».",
  "car.orReason": "Ou saisissez votre propre raison...",
  "car.reasonLabel": "Raison",
  "car.close": "Fermer",
  "car.keep": "Garder",
  "car.remove": "Retirer la voiture",
  "car.saveFailed": "Impossible d'enregistrer. Veuillez réessayer.",
  "car.reason.expensive": "Trop cher",
  "car.reason.old": "Trop ancien",
  "car.reason.far": "Loin de moi",
  "car.reason.sold": "Déjà vendu",
  "car.reason.style": "Pas mon style",

  "filters.title": "Plus de filtres",
  "filters.clear": "Effacer",
  "filters.priceRange": "Fourchette de prix",
  "filters.year": "Année",
  "filters.fuelType": "Carburant",
  "filters.location": "Localisation",
  "filters.apply": "Appliquer les filtres",
  "filters.popular": "Filtres populaires",

  "settings.title": "Paramètres",
  "settings.back": "Retour",
  "settings.intro": "Les changements s'appliquent immédiatement.",
  "settings.language": "Langue",
  "settings.languageHint": "Choisissez la langue du site",
  "settings.currency": "Devise par défaut",
  "settings.currencyHint": "Les prix du site sont affichés dans cette devise",
  "settings.notifications": "Notifications",
  "settings.notificationsHint": "Choisissez ce que vous voulez recevoir",
  "settings.newCars": "Nouvelles voitures",
  "settings.newCarsHint": "Soyez prévenu quand une voiture est publiée",
  "settings.localHint": "Enregistré sur cet appareil. Connectez-vous pour recevoir les alertes.",
  "settings.syncedHint": "Les alertes sont envoyées à votre compte.",
  "settings.savedPrefs": "Préférences enregistrées",
  "settings.saveFailed": "Impossible d'enregistrer les préférences",
  "settings.account": "Compte et profil",
  "settings.accountHint": "Gérez votre profil, vos annonces et votre sécurité",
  "settings.signIn": "Se connecter",
};

const sw: Dictionary = {
  "nav.home": "Nyumbani",
  "nav.cars": "Magari",
  "nav.sell": "Uza",
  "nav.messages": "Ujumbe",
  "nav.settings": "Mipangilio",

  "home.hero1": "Pata",
  "home.hero2": "Gari Linalofuata",
  "home.tagline1": "Endesha ndoto yako",
  "home.tagline2": "mjini Kigali",
  "home.browse": "Vinjari Magari",
  "home.searchPlaceholder": "Tafuta magari...",
  "home.searchAria": "Tafuta magari",
  "home.search": "Tafuta",
  "home.newCars": "Magari Mapya",
  "home.usedCars": "Magari Yaliyotumika",
  "home.moreFilters": "Vichujio Zaidi",
  "home.favorites": "Vipendwa",
  "home.heroAlt": "Gari lililoangaziwa Kigali",
  "home.offline": "Tunaonyesha mifano ya showroom — API haipatikani",
  "home.featured": "Magari Yaliyoangaziwa",
  "home.seeAll": "Ona Zote",
  "home.viewDetails": "Tazama Maelezo",
  "home.available": "Magari Yanayopatikana",
  "home.whyChoose": "Kwa nini uchague KIGALI CAR'S TRADE?",
  "home.trust1": "Muuzaji\nAnayeaminika",
  "home.trust2": "Bei Nzuri",
  "home.trust3": "Msaada 24/7",
  "home.trust4": "Kigali, Rwanda",
  "home.sellTitle": "Uza Gari Lako kwa Urahisi!",
  "home.sellSubtitle": "Fikia wanunuzi wengi Kigali",
  "home.postCar": "Tangaza Gari Lako",
  "home.notificationsAria": "Arifa",
  "home.accountAria": "Akaunti",
  "home.showImage": "Onyesha picha {n}",
  "home.showCar": "Onyesha {car}",

  "cars.title": "Magari Yote",
  "cars.mineTitle": "Matangazo Yangu",
  "cars.tagline1": "Gundua magari bora",
  "cars.tagline2": "mjini Kigali",
  "cars.searchPlaceholder": "Tafuta kwa chapa, modeli...",
  "cars.searchAria": "Tafuta magari",
  "cars.search": "Tafuta",
  "cars.all": "Zote",
  "cars.new": "Mpya",
  "cars.used": "Zilizotumika",
  "cars.price": "Bei",
  "cars.saveSearch": "Hifadhi utafutaji",
  "cars.offline": "Tunaonyesha mifano ya showroom — API haipatikani",
  "cars.noMatch": "Hakuna gari linalolingana na utafutaji wako",
  "cars.tryDifferent": "Jaribu chapa nyingine au futa vichujio.",
  "cars.clearFilters": "Futa vichujio",
  "cars.nextPage": "Ukurasa unaofuata",
  "cars.filtersTitle": "Vichujio vya Utafutaji",
  "cars.closeFilters": "Funga vichujio",
  "cars.priceRange": "Kiwango cha Bei",
  "cars.year": "Mwaka",
  "cars.fuelType": "Aina ya Mafuta",
  "cars.location": "Mahali",
  "cars.anyYear": "Mwaka Wowote",
  "cars.anyFuel": "Mafuta Yoyote",
  "cars.anyLocation": "Mahali Popote",
  "cars.applyFilters": "Tumia Vichujio",
  "cars.popular": "Vichujio Maarufu",
  "cars.saveSearchTitle": "Hifadhi utafutaji huu",
  "cars.saveSearchBody": "Tutakujulisha gari linalofanana linapotangazwa.",
  "cars.searchName": "Jina la utafutaji",
  "cars.cancel": "Ghairi",
  "cars.save": "Hifadhi",
  "cars.filterFirst": "Weka kichujio kimoja kwanza, kisha uhifadhi.",
  "cars.giveName": "Ipe utafutaji huu jina.",
  "cars.savedNote": "Imehifadhiwa — utajulishwa gari linalofanana linapotangazwa.",
  "cars.saveFailed": "Imeshindwa kuhifadhi utafutaji huu",
  "cars.under": "Chini ya {price}",
  "cars.maxPrice": "Bei ya juu zaidi",
  "cars.accountAria": "Akaunti",
  "cars.searchIcon": "Tafuta",

  "car.new": "Mpya",
  "car.used": "Iliyotumika",
  "car.viewDetails": "Tazama Maelezo",
  "car.more": "Zaidi",
  "car.less": "Kidogo",
  "car.notInterested": "Sipendi",
  "car.notInterestedIn": "Sipendi {car}",
  "car.whyTitle": "Kwa nini hupendi gari hili?",
  "car.whyBody": "Andika kwa nini hutaki gari hili — litaenda kwenye orodha yako ya « Sipendi ».",
  "car.orReason": "Au andika sababu yako...",
  "car.reasonLabel": "Sababu",
  "car.close": "Funga",
  "car.keep": "Liache",
  "car.remove": "Ondoa gari",
  "car.saveFailed": "Imeshindwa kuhifadhi. Tafadhali jaribu tena.",
  "car.reason.expensive": "Ghali sana",
  "car.reason.old": "Mzee sana",
  "car.reason.far": "Mbali nami",
  "car.reason.sold": "Tayari limeuzwa",
  "car.reason.style": "Si mtindo wangu",

  "filters.title": "Vichujio Zaidi",
  "filters.clear": "Futa",
  "filters.priceRange": "Kiwango cha Bei",
  "filters.year": "Mwaka",
  "filters.fuelType": "Aina ya Mafuta",
  "filters.location": "Mahali",
  "filters.apply": "Tumia Vichujio",
  "filters.popular": "Vichujio Maarufu",

  "settings.title": "Mipangilio",
  "settings.back": "Rudi",
  "settings.intro": "Mabadiliko yanatumika mara moja.",
  "settings.language": "Lugha",
  "settings.languageHint": "Chagua lugha ya tovuti",
  "settings.currency": "Sarafu chaguo-msingi",
  "settings.currencyHint": "Bei kwenye tovuti zinaonyeshwa kwa sarafu hii",
  "settings.notifications": "Arifa",
  "settings.notificationsHint": "Chagua unachotaka kujulishwa",
  "settings.newCars": "Magari mapya",
  "settings.newCarsHint": "Julishwa gari jipya linapotangazwa",
  "settings.localHint": "Imehifadhiwa kwenye kifaa hiki. Ingia kupokea arifa.",
  "settings.syncedHint": "Arifa zinatumwa kwenye akaunti yako.",
  "settings.savedPrefs": "Mapendeleo yamehifadhiwa",
  "settings.saveFailed": "Imeshindwa kuhifadhi mapendeleo",
  "settings.account": "Akaunti na wasifu",
  "settings.accountHint": "Dhibiti wasifu wako, matangazo na usalama",
  "settings.signIn": "Ingia",
};

const MESSAGES: Record<LanguageCode, Dictionary> = { en, rw, fr, sw };

const LANGUAGE_KEY = "kct:language";

type I18nContextValue = {
  language: LanguageCode;
  setLanguage: (code: LanguageCode) => void;
  /** Looks up a message, filling {placeholders} from `vars`. */
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

/** French and Kiswahili browsers start in their own language; everyone else gets English. */
function detectBrowserLanguage(): LanguageCode {
  if (typeof navigator === "undefined") return "en";
  const tags = navigator.languages?.length ? navigator.languages : [navigator.language || ""];
  for (const tag of tags) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "fr") return "fr";
    if (base === "sw") return "sw";
  }
  return "en";
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // English is the server and first-render default; the saved choice or the
  // browser language is applied after mount so hydration stays consistent.
  const [language, setLanguageState] = useState<LanguageCode>("en");

  useEffect(() => {
    const saved = window.localStorage.getItem(LANGUAGE_KEY);
    if (saved && LANGUAGES.some((l) => l.code === saved)) {
      setLanguageState(saved as LanguageCode);
    } else {
      setLanguageState(detectBrowserLanguage());
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLanguageState(code);
    window.localStorage.setItem(LANGUAGE_KEY, code);
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => {
      let text = MESSAGES[language][key] ?? en[key] ?? key;
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.split(`{${name}}`).join(String(value));
        }
      }
      return text;
    },
    [language],
  );

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside LanguageProvider");
  return ctx;
}
