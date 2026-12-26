// Which English Wikipedia article is about an outline whose source gives it no Wikidata item, where the one titled as its name
// isn't: "Iowa" on the map of 1530 is the Iowa people, and the article "Iowa" is the state. null is for one with no article
// that fits, which then has no facts. A function gives it by the year the outline starts. Used by build-facts.mjs.
export const ARTICLES = {
  // Peoples of North America that a state or a city is named after.
  Alabama: 'Alabama people',
  Biloxi: 'Biloxi people',
  Delaware: 'Lenape',
  Illinois: 'Illinois Confederation',
  Iowa: 'Iowa people',
  Miami: 'Miami people',
  Missouri: 'Missouria',
  // On Long Island: the Montauk, misspelled.
  Montana: 'Montaukett',
  Nayarit: null,
  Omaha: 'Omaha people',
  Spokane: 'Spokane people',
  // Older states and peoples that a country, province or city of today shares its name with.
  Aceh: 'Aceh Sultanate',
  Assam: 'Ahom kingdom',
  Benin: 'Kingdom of Benin',
  Burma: 'Konbaung dynasty',
  Burundi: 'Kingdom of Burundi',
  Canada: 'British North America',
  Ceylon: 'Dutch Ceylon',
  Dahomey: 'Dahomey',
  Egypt: 'Khedivate of Egypt',
  Ethiopia: (year) => (year < 1960 ? 'Ethiopian Empire' : 'Ethiopia'),
  'Islamic Emirate of Afghanistan': 'Islamic Emirate of Afghanistan (1996\u20132001)',
  Kauthara: 'Champa',
  Lombardy: 'Duchy of Milan',
  Luxembourg: 'Duchy of Luxembourg',
  Mali: 'Mali Empire',
  Milan: 'Duchy of Milan',
  Orissa: 'Gajapati Empire',
  'Papua New Guinea': 'Indigenous people of New Guinea',
  Rwanda: 'Kingdom of Rwanda',
  Senegal: null,
  Taiwan: 'Taiwanese indigenous peoples',
  Tibet: 'Ganden Phodrang',
  // The wrong time, or not a place at all.
  Cambodia: 'Cambodia',
  Honduras: 'Honduras',
  'Islamic states': null,
  'Kingdom of France': 'Kingdom of France',
  'Kingdom of Hungary': 'Kingdom of Hungary (1526\u20131867)'
}
