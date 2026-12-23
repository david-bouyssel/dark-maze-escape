# Langues zh, ja, ko : chinois, japonais, coréen

## 1. Résumé
Trois langues de plus dans l'interface, soit neuf : fr, en, es, it, de, pt, zh, ja, ko. Chaque langue a ses textes, sa détection, son drapeau et ses polices système.

- **Dans le périmètre** : trois fichiers de textes, `i18n.js`, `flags.js`, valeur de l'attribut `lang`, CSS (polices, coupure de ligne, rangée de drapeaux), docs, tests.
- **Hors périmètre** : chinois traditionnel, police embarquée ou téléchargée, mémorisation de la langue, écriture verticale, changement des touches.

Aucune réserve sur la demande.

## 2. Architecture et fichiers
Ni nouvelle couche, ni modèle de données, ni stockage, ni réseau. L'ordre partout est `fr, en, es, it, de, pt, zh, ja, ko`.

| Fichier | Changement |
|---|---|
| `src/i18n/zh.js`, `ja.js`, `ko.js` (nouveaux) | `export const zh = Object.freeze({…})` (idem `ja`, `ko`), mêmes clés dans le même ordre et mêmes `{paramètres}` que `fr.js` |
| `src/i18n/i18n.js` | imports, `LOCALES`, `LOCALE_CODES`, expression de `detectLocale`, JSDoc, nouvelle fonction `localeTag` |
| `src/i18n/flags.js` | entrées `zh`, `ja`, `ko` (§5) |
| `src/main.js` | `applyLocale` : `documentElement.lang = localeTag(locale)` et `button.lang = localeTag(code)` ; `data-lang` garde le code court |
| `src/styles.css` | §4 |
| `AGENTS.md`, `README.md`, `docs/agents/*` | §7 |

`index.html` ne change pas : les drapeaux sont créés par `buildFlagButtons`.

## 3. Codes, détection, attribut `lang`
- **Codes** : `zh` (simplifié), `ja`, `ko`.
- **`detectLocale`** : `/^(fr|en|es|it|de|pt|zh|ja|ko)(-|$)/i`, première langue du navigateur seulement (inchangé). `zh-CN`, `zh-TW`, `zh-HK`, `zh-Hant-TW` donnent `zh` : un lecteur du traditionnel lit mieux le simplifié que l'anglais.
- **`localeTag(code)`** (exportée, pure) renvoie la valeur BCP 47 de l'attribut `lang` : `zh` donne `zh-Hans`, tout autre code connu est rendu tel quel, un code inconnu donne `DEFAULT_LOCALE`.
- **Pourquoi `zh-Hans`** : les idéogrammes unifiés (直, 骨, 角…) ont une forme par langue. Sur Android et Linux, c'est `lang` qui choisit la forme, et `zh` seul est ambigu. `:lang(zh)` sélectionne aussi `zh-Hans`.
- `getLocale()` renvoie toujours `zh`.

## 4. Mise en page (`styles.css`)
**Polices**, après la règle `body`. La police CJK passe en premier, pour que l'alignement vertical, la graisse et la ponctuation pleine chasse viennent d'une même police :
- `body:lang(zh)` : "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", system-ui, sans-serif
- `body:lang(ja)` : "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", system-ui, sans-serif
- `body:lang(ko)` : "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", "Noto Sans KR", system-ui, sans-serif

Prendre « Yu Gothic UI », jamais « Yu Gothic », trop maigre sur fond sombre. Aucun `@font-face`. Boutons et champs ont déjà `font: inherit`.

**Graisse et hauteur de ligne** : les graisses 600 et 700 tombent sur le gras de ces polices, rien à changer. Les hauteurs de ligne du projet sont numériques (1.5, 1.2 pour les légendes, 1.1 pour les boutons tactiles à deux lignes) : la bande de légendes de 3.2rem garde ses deux lignes. Ne pas passer à `normal`.

**Coupure de ligne** :
- `body:lang(ko) { word-break: keep-all; overflow-wrap: break-word; }` : coupe aux espaces, jamais dans un mot, sauf mot plus large que sa boîte.
- `body:lang(ja) { line-break: strict; }` : pas de petit kana ni de ー en début de ligne. Rien pour `zh`, la règle par défaut convient.
- `text-wrap: balance` sur `.subtitle`, `.end-message` et `.help` en `:lang(zh)` et `:lang(ja)`, contre un caractère seul sur la dernière ligne.

**Rangée de drapeaux** : neuf boutons de 32 px et huit espaces de 8 px font 352 px, pour 343 px utiles à 375 px de large. Donc `flex-wrap: wrap` sur `#lang-flags`, et `gap: 4px` sous `@media (max-width: 400px)` : 320 px, une seule ligne à 375 et à 360 px. À 320 px, deux lignes sont acceptées. La taille du bouton ne change pas (32 × 24 px).

**Contraintes de longueur** (tenues par les textes, sans CSS) :

| Zone | Limite (caractères pleine chasse) |
|---|---|
| `touch.map`, `touch.pause`, `touch.fire` (une ligne, 1.2rem) | 4 |
| `touch.strafeMode`, `touch.alwaysRun` (0.8rem) | 6 |
| `victory.skipHint` (la moitié de la vue à 375 px) | 10 en zh et ja ; en ko, deux lignes acceptées |
| `version.*Detail`, `quit.message` | 40 |
| Boutons `title.*`, `fps.exit`, `quit.*` | 12 |

Cartes de version, popin « Quitter », règles (60ch, soit environ 32 idéogrammes par ligne), écran de fin et tableaux : aucune règle à ajouter. Ces textes sont plus courts qu'en allemand.

## 5. Drapeaux
ViewBox 3 × 2, rendu de 24 × 16 px (8 px par unité), avec `WHITE`, `RED`, `BLUE` et le jaune `#e0b122`.
- **zh** : fond `RED`. Grande étoile `M0.55 0.13L0.64 0.42L0.95 0.42L0.7 0.6L0.8 0.89L0.55 0.71L0.3 0.89L0.4 0.6L0.15 0.42L0.46 0.42Z`. Quatre petites étoiles réduites à des losanges de demi-diagonale 0.13, centrés en (1.15, 0.2), (1.38, 0.42), (1.38, 0.75), (1.15, 0.98). Simplifications admises : étoiles agrandies, petites étoiles sans branches ni orientation.
- **ja** : fond `WHITE`, disque `RED` de rayon 0.6 au centre : `M1.5 0.4A0.6 0.6 0 1 0 1.5 1.6A0.6 0.6 0 1 0 1.5 0.4Z`.
- **ko** : fond `WHITE`, disque `RED` de rayon 0.5 au centre, puis la moitié basse `BLUE` : `M1.084 0.723A0.25 0.25 0 0 0 1.5 1A0.25 0.25 0 0 1 1.916 1.277A0.5 0.5 0 0 1 1.084 0.723Z`. Un trigramme par coin en `#111111`, centrés en (0.74, 0.49), (2.26, 0.49), (0.74, 1.51), (2.26, 1.51), perpendiculaires à la diagonale : trois barres de 0.5 × 0.08, espacées de 0.13. Simplification admise : barres toutes pleines, sans coupure. À 1x elles se lisent comme une marque sombre ; c'est accepté.

## 6. Textes
### Contrat entre le socle et la rédaction
- Le socle importe `{ zh }`, `{ ja }`, `{ ko }` depuis `./zh.js`, `./ja.js`, `./ko.js`. Les fichiers de langue n'importent rien.
- Même ensemble de clés et de paramètres que `fr.js`, aucune valeur vide, objet gelé. La rédaction part de `fr.js` et consulte `en.js` en cas de doute.
- Inchangés : `app.title` (« Dark Maze Escape »), symboles ▲ ▼ ↺ ↻ ◀ ▶, `scores.sizeValue`, `replay.time`.
- `lang.name` : 简体中文, 日本語, 한국어.
- Séquences exactes, en ASCII avec espaces : `↑ ↓`, `← →`, `Alt + ← →`, `Tab`, `Ctrl`, `Esc`. Chiffres en demi-chasse.

### Règles d'écriture
- **Ponctuation** : zh et ja en pleine chasse (：，。！？（）, et 、 en ja), sans espace autour. ko en demi-chasse avec espaces. Guillemets : zh “ ”, ja 「 」, ko “ ”. Légendes de sons entre `[ ]` ASCII partout.
- **Paramètres** : espace entre idéogramme et nombre en zh (« 第 {rank} 名 »), pas en ja (« {rank}位 »), pas avant le compteur en ko (« {rank}위 »). Pas d'espace avant `%`.
- **Coréen** : jamais après un paramètre une particule qui dépend de la consonne finale (은/는, 이/가, 을/를, 으로/로). Tourner la phrase autrement.
- **Ton** : zh en 你, direct. ja en です・ます pour règles et messages, sans あなた, forme brève pour accroches et boutons. ko en 하세요/합니다 pour règles et messages, forme brève (…하라) pour les accroches.
- Pas de mot à mot : textes courts, tels qu'un jeu natif les écrirait.
- **Cohérence** : un bouton cité dans une phrase (règles, pause, partage) reprend à l'identique le texte du bouton.

### Noms de touches
Shift, Caps Lock, Esc, Tab, Ctrl, Alt dans les trois langues, tels que gravés sur les claviers. Deux précisions, dans `rules.controlsKeyboard` et `rules.shooterControlsKeyboard` :
- ja : sur un clavier japonais, Verr Maj s'active par Shift + Caps Lock. L'écrire. Le code lit l'état du verrouillage, donc rien à changer.
- ko : l'Alt de droite est souvent la touche 한/영. Écrire « 왼쪽 Alt + ← → » (Alt de gauche).

### Glossaire
| Terme | zh | ja | ko |
|---|---|---|---|
| monstre | 怪物 | モンスター | 괴물 |
| labyrinthe | 迷宫 | 迷路 | 미로 |
| sortie | 出口 | 出口 | 출구 |
| graine | 种子 | シード値 | 시드 |
| Fuite / Chasse | 逃脱 / 狩猎 | 脱出 / 狩り | 탈출 / 사냥 |
| manche, partie | 本局, 游戏 | ゲーム | 게임 |
| Facile / Normal / Cauchemar | 简单 / 普通 / 噩梦 | かんたん / ふつう / 悪夢 | 쉬움 / 보통 / 악몽 |
| pas de côté | 平移 | 横移動 | 옆걸음 |
| toujours courir | 始终奔跑 | 常に走る | 항상 달리기 |
| traquer | 追踪 | 追跡 | 추격 |
| tuer (compteur) | 击杀 | 撃破 | 처치 |
| boule d'énergie / tirer | 能量球 / 射击 | エネルギー弾 / 撃つ | 에너지 구체 / 발사 |
| carte / pause | 地图 / 暂停 | マップ / ポーズ | 지도 / 일시정지 |
| score / replay | 得分 / 回放 | スコア / リプレイ | 점수 / 리플레이 |
| tuile (distance) | 格 | マス | 칸 |
| bong bong | [咚咚] | [ドーン ドーン] | [쿵 쿵] |

### Formats hors des fichiers i18n (vérifiés dans `src/`)
- `formatNumber` (`toLocaleString(getLocale())`) et `decimalSeparator` : corrects en zh, ja, ko (virgule des milliers, point décimal).
- `formatDuration` (m:ss) : universel. `end.scoreRank` : l'ordinal est dans la ressource.
- Légendes : `main.js` joint le type et le côté par une espace, correct après `]`. Aucun texte n'est dessiné dans un canvas (pas de `fillText`). Aucun changement de code.

## 7. Documentation
- `AGENTS.md` : « 6 langues » devient 9, avec la liste des fichiers. Remplacer aussi « bouton … langue suivante du cycle », périmé, par les drapeaux, un par langue.
- `README.md` : « six langues » devient neuf, avec la liste.
- `docs/agents/conventions.md` : liste des fichiers, « 6 langues », `#lang-toggle-button` et `toggleLocale()` périmés (`#lang-flags`, `selectLocale`). « Ajouter une langue » : fichier, `LOCALES`, `LOCALE_CODES`, `detectLocale`, `FLAGS`, `localeTag` et police `:lang()` si besoin.
- `docs/agents/architecture.md` : fichiers de langue, `flags.js`, `localeTag`. `docs/agents/decisions.md` : neuf langues, simplifié seul, polices système. `docs/agents/testing.md` : nom du fichier de test renommé (§8).

## 8. Découpage et tests
**Découpage proposé** : lot 1 socle (§2 sauf fichiers de langue, §3 à §5, §7) ; lot 2 `zh.js` et `ja.js` ; lot 3 `ko.js`. Les périmètres sont exclusifs, et le contrat du §6 suffit pour travailler en parallèle. `npm test` ne passe qu'une fois les trois lots réunis. Noter les lots de rédaction M au moins : la qualité de langue en dépend.

**Tests à changer** :
- `i18n-six-locales.test.js`, à renommer `i18n-all-locales.test.js` : ajouter zh, ja, ko à `ALL` ; compter par `LOCALE_CODES.length` au lieu de 6 ; ordre, cycle et noms propres ; code refusé `xx` au lieu de `ja` ; langues non prises en charge `ru`, `zhx`, `jam`, `kok` ; `['ja', 'de']` donne `ja` ; motifs de « Tab » et « M » acceptant aussi `：`.
- `i18n-locales.test.js` : `ja` et `zh-CN` ne sont plus refusés ni `en` ; utiliser `xx` et `ru`.
- `flags.test.js` : 9 codes. `title-art-labels.test.js` : 9 langues.
- `screens-navigation.test.js` : 9 drapeaux ; `lang` du bouton égal à `localeTag(data-lang)`.

**Tests nouveaux** :
- `detectLocale` : `zh`, `zh-CN`, `zh-TW`, `zh-HK`, `zh-Hant-TW`, `ZH-cn`, `ja-JP`, `ko-KR`. `localeTag` : neuf codes, plus code inconnu et non-chaîne.
- Textes zh, ja, ko : chaque texte, hors clés inchangées et `footer.*`, contient un idéogramme (zh, sans kana ni hangul), un idéogramme ou un kana (ja, sans hangul), un hangul (ko, sans kana) ; `ja.js` contient des kana dans l'ensemble ; moins de 10 % de textes égaux à `en` ; limites du §4 pour `touch.*` et `victory.skipHint` ; ko sans particule interdite juste après `}`.
- Boutons cités : `rules.controlsTouch` contient les textes de `touch.strafeMode`, `touch.alwaysRun`, `touch.map`, `touch.pause` ; `rules.share` contient `share.copy` ; `pause.message` contient `pause.resume`.
- Fonctionnel : navigateur `['zh-TW']` donne `documentElement.lang === 'zh-Hans'` et l'interface chinoise ; clic sur `ja` puis `ko` ; écran de fin ouvert, le changement vers `ja` retraduit bilan et score.
- CSS : une règle `:lang()` par langue, ni `@font-face` ni `url(`, `keep-all` pour ko, `flex-wrap` sur `#lang-flags`.

## 9. Critères visuels
Bureau (1280 × 800), sauf mention contraire.
- **V1** — écran de version, chaque langue choisie par son drapeau : cartes et accroche dans la langue, aucun carré vide, aucun caractère seul en dernière ligne.
- **V2** — même écran, pied de page zoomé : neuf drapeaux distincts ; Chine, Japon et Corée du Sud reconnaissables ; drapeau courant mis en évidence.
- **V3** — 375 × 812, écran titre : neuf drapeaux sur une ligne, sans défilement horizontal, boutons lisibles.
- **V4** — 375 × 812, règles en Chasse, une capture par langue : texte dans le cadre, coréen coupé aux espaces, aucune ligne débutant par une ponctuation, « Fermer » visible.
- **V5** — 375 × 812, partie en Chasse, en japonais puis en coréen : boutons tactiles entiers, sans débordement ni chevauchement, compteur sous la barre de tir.
- **V6** — 375 × 812, popin « Quitter », en coréen puis en chinois : titre, message et deux boutons dans le cadre.
- **V7** — victoire en Fuite, en japonais : bilan, score, rang et top 5 traduits, rien de coupé en largeur.
- **V8** — partie avec un son du monstre, en chinois : légende entière, non rognée en hauteur.

## 10. Risques
- **Qualité des traductions** : relecture par un locuteur natif conseillée, les tests ne jugent pas le style.
- **Polices absentes** (Linux minimal) : carrés vides possibles. Accepté, puisqu'aucune police n'est embarquée. La vague `visual-qa` ne couvre que les polices de la machine de test.
- **Lecteurs du chinois traditionnel** : ils reçoivent du simplifié ; `zh-Hant` pourra s'ajouter plus tard.
