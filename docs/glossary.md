# Glossary

reviewed: 2026-12-05

The words the app uses, and what they mean in it.

| Term | Meaning |
|---|---|
| **User** | Someone with an account: a player of AWT. |
| **Maintainer** | Whoever looks after the app and its game data. The maintainer has no special screens in the app. |
| **Character** | One of your AWT characters, with a name, a class (Warrior, Mage or Rogue) and a level. You can have up to 10, retired ones included. |
| **Retired character** | A character you've stopped playing. Hidden from your main list, shown under *Retired*, kept whole, and can be brought back. |
| **Category** | One of the seven inventory sections: Weapons, Armor, Skills, Familiars/Allies, Consumables, Items, Components. |
| **Entry** | One thing a character has in a category, such as a sword, a potion or a skill. |
| **Equipped / in use** | A weapon or piece of armor in a slot, or an arcane item in an arcane slot. An *active* ally, or an active item that isn't arcane, counts the same way. |
| **Paper doll** | The character's equipment slots: Head, Chest and the rest, plus Main hand and Off hand. Each piece of armor fits one kind of slot. |
| **Arcane item / arcane slot** | An arcane item is in use only while it's in an arcane slot, and never takes a paper-doll slot. The number of arcane slots comes from class and level, plus bonuses. |
| **Rarity** | An optional label on a weapon, armor or item: Epic, Legendary, Divine or Mythic. Some rarities limit how many can be equipped or active at once, or may need a minimum level. |
| **Active** | An item that isn't arcane counts while it's active, which it is unless you untick it; a familiar or ally counts while it's ticked active. |
| **Allowance** | How many items of a rarity a character may have equipped or active at once. |
| **Permission** | Whether a character may equip a kind of thing: Weapon Use, Ranged Weapon Use, Armor Use, Dual Wielding. |
| **Bonus** | Something a source adds to a character: CM, mitigation, hearts, an extra die, extra slots, an allowance, a permission, extra damage, or an effect such as a resistance. |
| **Grant** | The JSON file's word for a bonus: an entry's or a title's `grants`, and a character's `manualGrants` (see [Importing](importing.md)). |
| **Source** | What a bonus comes from: an entry (only while equipped or active), a skill, a title, or a manual bonus with a reason. |
| **Situational** | A bonus with a condition, such as "vs Evil". Listed with its source, never added to a total. The one exception: a skill can make a growing die (such as a Holy Die) always count. |
| **Class bonus** | Combat Bonus (Warrior), Arcane Bonus (Mage) or Stealth Bonus (Rogue), from the level chart. Part of CM, and shown on its own. From level 10, a Rogue's Stealth Bonus is dice plus a number, such as 1d4 + 3: the number counts in CM, and the dice are rolled with the combat dice. |
| **CM** | Combat modifier: the class bonus plus every CM bonus that counts. Shown with where it comes from. |
| **Mitigation** | Hearts of damage taken off each hit. Bonuses from every source add up. |
| **Combat dice** | The dice a character rolls in combat: the level chart's (such as 1d20 + 1d4), plus extra dice from bonuses, each with its source. |
| **Damage** | The hearts a character's attack deals: a base of 1, plus every extra damage bonus that counts, whatever its type. Shown with where it comes from. |
| **Title** | An honour from the game, with a name and a description. Applies to all your characters unless you make it one character's. Patreon tiers are titles too. |
| **Skill list** | The game's skills and spells, which skills are picked from, never typed in. |
| **Replaced skill** | A skill the skill list has replaced with a new one. A character keeps it until you accept the replacement or remove it; it's listed under *Skills to review*. |
| **Needs … mark** | Shown on an equipped weapon or armor while the character lacks the permission it needs. A warning, never a block. |
| **Item family** | An optional group an item belongs to by origin or theme, across categories. Typed by you, with suggestions. |
| **Weapon group** | The kind of weapon, such as Sword, Dagger or Bow. |
| **Component tier** | A crafting component's tier, usually Minor, Major, Epic or Legendary, but typed by you. Unrelated to rarity. |
| **Used** | A consumable or component spent in play. Its quantity drops by one; it can be restored. |
| **Traded** | An entry traded or given away. It leaves the inventory and the history keeps a copy. |
| **Hard delete** | Removing an entry added by mistake. It leaves no trace in the history. |
| **History** | A character's dated record of entries gained, used, traded and restored, and of level and class changes. Records can't be edited. |
| **Over-limit alert** | A notice on a character with more equipped (or active) than it's now allowed, because a bonus was lost or two phones equipped the same slot without signal. |
| **Reference data** | The game's fixed lists the app works from (the level chart, slot kinds, rarities and the skill list), and the common suggestions for fields you type. |
| **Quickslot** | A game feature still being worked out with the DMs. Not in the app yet. |
| **DM Arcane** | A game feature still being worked out with the DMs. Until then, a DM Arcane item is recorded as an ordinary arcane item, with a note. |
