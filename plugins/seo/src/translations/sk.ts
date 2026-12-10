import type { GenericTranslationsObject } from '@payloadcms/translations'

export const sk: GenericTranslationsObject = {
  $schema: './translation-schema.json',
  'plugin-seo': {

    metaGroupLabel: 'SEO',
    metaGroupDescription: 'Metadáta pre vyhľadávače a zdieľanie na sociálnych sieťach.',
    tabContent: 'Obsah',
    tabSocial: 'Sociálne siete',
    tabPreview: 'Náhľad',


    metaTitleLabel: 'Titulok',
    metaTitleDescription: 'Zobrazuje sa vo výsledkoch vyhľadávania a na karte prehliadača. Približne 50–60 znakov.',
    metaDescriptionLabel: 'Popis',
    metaDescriptionDescription: 'Zobrazuje sa pod titulkom vo výsledkoch vyhľadávania. Približne 100–150 znakov.',
    metaKeywordsLabel: 'Kľúčové slová',
    metaKeywordsDescription: 'Kľúčové slová oddelené čiarkou (starší meta tag, stále užitočný).',
    metaImageLabel: 'Obrázok',
    metaImageDescription: 'Náhľad pri zdieľaní na sociálnych sieťach a vo výsledkoch vyhľadávania.',
    metaImageUrlDescription: 'Verejná URL obrázka pre zdieľanie a výsledky vyhľadávania.',


    socialLabel: 'Sociálne siete',
    socialDescription: 'Metadáta Open Graph a Twitter Card. Keď sú prázdne, použijú sa základné polia.',
    ogTitleLabel: 'OG titulok',
    ogTitleDescription: 'Titulok pre Open Graph. Približne 40–90 znakov.',
    ogDescriptionLabel: 'OG popis',
    ogDescriptionDescription: 'Popis pre Open Graph. Približne 100–200 znakov.',
    ogImageLabel: 'OG obrázok',
    ogImageUrlDescription: 'Verejná URL obrázka pre Open Graph.',
    ogTypeLabel: 'OG typ',
    ogTypeDescription: 'Typ objektu Open Graph, zvyčajne „website“ alebo „article“.',


    twitterCardLabel: 'Twitter karta',
    twitterTitleLabel: 'Twitter titulok',
    twitterTitleDescription: 'Keď je prázdny, použije sa OG titulok, potom meta titulok.',
    twitterDescriptionLabel: 'Twitter popis',
    twitterImageLabel: 'Twitter obrázok',


    metadataGroupLabel: 'Metadáta webu',
    metadataGroupDescription:
      'Predvolené SEO nastavenia celého webu, zoskupené podľa úlohy v schéme JSON-LD. Jazyk určuje smerovanie next-intl; polia jednotlivých dokumentov tieto hodnoty prepisujú. Z nich vzniká JSON-LD Organization / WebSite / Product na každej stránke.',
    sharedGroupLabel: 'Spoločné (Organization + WebSite + Product)',
    sharedGroupDescription:
      'Polia použité vo všetkých troch schémach JSON-LD. Názov sa použije v Organization.name, WebSite.name, Product.name a Product.brand.name; logo v Organization.logo a Product.image.',
    organizationGroupLabel: 'Organizácia',
    organizationGroupDescription: 'Polia, ktoré používa iba schéma JSON-LD Organization.',
    productGroupLabel: 'Produkt',
    productGroupDescription: 'Polia, ktoré používa iba schéma JSON-LD Product.',
    siteNameLabel: 'Názov webu',
    siteNameDescription:
      'Názov značky tak, ako sa má zobraziť pri zdieľaní. V JSON-LD sa použije v Organization.name, WebSite.name, Product.name a Product.brand.name.',
    siteDescriptionLabel: 'Popis webu',
    siteDescriptionDescription:
      'Popis produktu v jednom odseku. V JSON-LD sa použije v Organization.description, WebSite.description a Product.description. Približne 150–200 znakov.',
    siteLogoLabel: 'URL loga',
    siteLogoDescription:
      'Absolútna URL loga značky (PNG/SVG). V JSON-LD sa použije v Organization.logo a Product.image.',
    siteSameAsLabel: 'URL profilov na sociálnych sieťach',
    siteSameAsDescription:
      'Oficiálne URL profilov na sociálnych sieťach (LinkedIn, Twitter, Facebook, Instagram, YouTube, …). V JSON-LD sa zobrazia ako Organization.sameAs, jeden riadok na profil.',
    siteOffersLabel: 'Ponuka produktu',
    siteOffersDescription:
      'Jedna ponuka (Offer) pre JSON-LD Product. Camasys predvolene používa zástupnú ponuku „kontaktujte nás“ (cena 0, InStock); pre skutočné ceny ju upravte.',
    siteOffersPriceLabel: 'Cena',
    siteOffersPriceDescription: 'Číselná cena ako text (napr. „0“ alebo „99.00“). Pre „kontaktujte obchod“ alebo bezplatný SaaS použite „0“.',
    siteOffersCurrencyLabel: 'Mena',
    siteOffersCurrencyDescription: 'Kód meny podľa ISO 4217, napr. „EUR“.',
    siteOffersAvailabilityLabel: 'Dostupnosť',
    siteOffersAvailabilityDescription: 'URL dostupnosti podľa schema.org. Väčšina B2B SaaS by pri cene „kontaktujte nás“ mala použiť InStock a cenu 0.',
    twitterSiteLabel: 'Twitter účet webu',
    twitterSiteDescription: '@meno účtu webu, napr. „@vasaznacka“. Zobrazí sa ako twitter:site.',
    twitterCreatorLabel: 'Twitter autor',
    twitterCreatorDescription:
      'Predvolené @meno autora. Zobrazí sa ako twitter:creator.',
    defaultOgImageLabel: 'Predvolený obrázok Open Graph',
    defaultOgImageDescription:
      'Absolútna URL predvoleného og:image / twitter:image (odporúča sa 1200×630). Použije sa, keď meta polia stránky nemajú obrázok.',


    autoGenerate: 'Vygenerovať automaticky',
    generateAi: 'Vygenerovať pomocou AI',
    generating: 'Generuje sa…',
    generateError: 'Generovanie zlyhalo: {{error}}',
    checksPassing: 'Splnené kontroly: {{current}}/{{max}}',
    preview: 'Náhľad',
    previewDescription: 'Skutočné výsledky vyhľadávania sa môžu líšiť podľa obsahu a relevancie.',
    previewSerp: 'Náhľad vo vyhľadávaní Google',
    previewOg: 'Náhľad Open Graph',
    previewTwitter: 'Náhľad Twitter karty',
    previewTitlePlaceholder: 'Pridajte titulok a uvidíte, ako vyzerá vo výsledkoch vyhľadávania.',
    previewDescriptionPlaceholder: 'Pridajte popis a uvidíte, ako vyzerá vo výsledkoch vyhľadávania.',
    robotsLabel: 'Roboty',


    almostThere: 'Takmer hotovo',
    // completes lengthTipTitle / lengthTipDescription ("… nájdete v "), hence the locative
    bestPractices: 'osvedčených postupoch',
    characterCount: '{{current}}/{{minLength}}–{{maxLength}} znakov, ',
    charactersLeftOver: 'zostáva {{characters}}',
    charactersToGo: 'chýba {{characters}}',
    charactersTooMany: '{{characters}} navyše',
    good: 'Dobré',
    lengthTipKeywords: 'Malo by to mať {{minLength}} až {{maxLength}} slov',
    lengthTipTitle:
      'Malo by to mať {{minLength}} až {{maxLength}} znakov. Ako písať dobré meta titulky, nájdete v ',
    lengthTipDescription:
      'Malo by to mať {{minLength}} až {{maxLength}} znakov. Ako písať dobré meta popisy, nájdete v ',
    missing: 'Chýba',
    noImage: 'Bez obrázka',
    imageAutoGenerationTip: 'Automatické generovanie použije vybraný hlavný obrázok.',
    tooLong: 'Príliš dlhé',
    tooShort: 'Príliš krátke'
  }
}
