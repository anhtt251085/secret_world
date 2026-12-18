# v2.0 wardrobe: design brief

The chibi kids are sold one outfit at a time, so every item has to read clearly at thumbnail size, mix with
the others, and still look like *one* character. This brief is the rulebook for the drawn wardrobe in
`apps/web/src/render/chibiWardrobe.ts`.

## Principles

1. **Silhouette first.** Each set changes the outline at least once (wings, a hat shape, a hem), so you can
   tell the sets apart in a crowd at 64 px.
2. **One hero colour per set, two support colours.** Line colour is always a deep shade of the fill (never flat
   black), the same rule as the characters.
3. **Cute and modest, always.** Child proportions, knee-length or longer skirts with a petticoat, nothing
   suggestive. "Little devil" means mischievous, not edgy: soft blacks, cherry red, hearts.
4. **Eyes stay visible.** Masks are frames around the eyes, glasses are tinted at most 25 %, and hats
   never come below the brows. The eyes carry the expressions and the motions.
5. **Animal ears always win.** Hats and hoods leave the ears out (in front of the brim or through a hood
   slit). The ears are the brand.
6. **Respect real cultures.** The yukata, áo dài and nón lá are drawn as children's festival clothes, the way
   families dress kids for 夏祭り and Tết, with the correct crossing (yukata: left panel over right) and
   proportions. No costumes that mock a culture.
7. **Motion-aware.** Back items (wings, capes) sit on their own bones and flutter or sway. Hand props are
   drawn in the hand, so a wave waves the wand and a cheer lifts the lantern.

## Slots

`head`, `face`, `top`, `bottom`, `shoes`, `accessory` (neck pieces such as scarves), `back` (wings, capes), and
`hand` (held props). The try-on keeps one item per slot, so a set is at most one item per slot. The new `back`
and `hand` slots let a fairy wear wings, hold a wand and wear a mask at once.

## Sets

| Set (collection) | Hero / support colours | Items | Silhouette idea |
| --- | --- | --- | --- |
| Little Witch (`magic`) | violet / orange, gold stars | dress, floppy hat, hooded cape | droopy hat tip, pointed hem |
| Halloween (`halloween`) | pumpkin orange / violet | bat wings, pumpkin hat | round hat, scalloped wings |
| Little Devil (`little_devil`) | soft black / cherry, pink | horns, pointy wings, dress, heart lollipop | spiky wings, tiny horns |
| Fairy Garden (`fairy`) | mint leaf / petal pink, white | see-through wings, butterfly mask, flower crown, petal dress, star wand, petal slippers, sparkle stickers | two-lobed wings, petal hem |
| Little Angel (`angel`) | white / gold, sky blue | halo, feather wings, cloud dress | floating halo, round feathers |
| Summer Festival (`matsuri`) | indigo / white morning glories, red obi | yukata, fox mask, goldfish fan, geta | straight robe, wide sleeves |
| Vietnamese festivals (`vn_festival`) | red / gold apricot blossoms, white | áo dài, nón lá, lì xì envelope, star lantern | long front panel, conical hat |
| Seaside (`seaside`) | navy / white, red | sailor dress, sailor beret, heart sunglasses | square sailor collar |
| Snow Day (`winter`) | red / cream | pompom beanie, striped scarf, fluffy boots, cocoa mug | big pompom, scarf tail |
| Little Royal (`royal`) | velvet red / gold, ermine white | star tiara, royal cape | spotted trim |

## Pricing (placeholders)

By slot: top 4.99, back 3.99, head 2.99, shoes and accessory 2.49, face and hand 1.99 (USD; JPY and VND at
the same tiers as the rest of the catalog). Final prices are a business decision.
