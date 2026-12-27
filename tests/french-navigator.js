// Langue du navigateur fixée au français pour les tests qui chargent src/main.js. Depuis Node 21,
// globalThis.navigator.languages suit la langue du poste : sans ce module, les textes attendus en
// français échouent sur une machine ou une CI en anglais. À importer en premier.
Object.defineProperty(globalThis, 'navigator', {
  configurable: true, writable: true, value: { userAgent: 'test', languages: ['fr-FR'] },
});
