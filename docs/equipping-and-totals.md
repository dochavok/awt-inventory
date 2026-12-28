# Equipping and totals

reviewed: 2026-12-27

A character's totals are never typed in. The app works them out from the level chart and from **bonuses**: what the character's equipped entries, skills, titles and manual bonuses add.

## Equipping

In a category's list, **Equip** puts an entry where it fits, in one tap: armor in its own slot, a two-handed weapon in both hands, a one-handed weapon in the Main hand (or the Off hand if the Main hand is taken, and the app then says so), and an arcane item in an arcane slot. On an entry's own page you can choose which hand a one-handed weapon goes in. **Unequip** takes it off again; it stays in the inventory. Equipping and unequipping aren't recorded in the history.

- An entry is equipped in one place at a time, whatever its quantity. To hold a dagger in each hand, add them as two entries.
- A shield fits the Off hand. A character can't hold two shields, until the DMs say otherwise.
- A bow and a melee weapon can be held together.
- Consumables, components, skills and items that aren't arcane can't be equipped. Familiars, allies and items that aren't arcane are made **active** instead, in their own form.

If there's no room, nothing changes and the app says which slot is full and what's in it. [Troubleshooting](troubleshooting.md) lists every reason equipping can be refused.

Weapons and armor also need a permission, such as Weapon Use or Armor Use. Without it they're still equipped, with a warning, and stay marked "Needs …" until the character has it. Some rarities limit how many a character may have equipped or active at once, such as one Legendary: equipping beyond that is refused. See [Permissions and rarity](permissions-and-rarity.md).

## The equipment page

**Equipment**, on the character's page, shows the paper doll: every slot (Head, Chest and the rest, plus Main hand and Off hand), with what's in it or *Empty*. A slot that comes from a bonus is marked with where it comes from, and an entry the character lacks a permission for is marked with what it needs, such as *Needs Armor Use*. Each equipped entry has **Unequip** there too.

Below it are the arcane items, with how many arcane slots are used. A character's arcane slots are the class's starting number, plus one at each level where the level chart gives one, plus any arcane slot bonuses. For the guide's made-up sample character, before the trade in the alert example below (only the slots with something in them, or from a bonus, are shown here):

<!-- generated: equipment-example -->
```text
Head: Starglass Circlet · Needs Armor Use
Back: Dusk Cloak · Needs Armor Use
Back 2: Grey Cloak (from Wayfarer's Sash) · Needs Armor Use
Belt: Wayfarer's Sash · Needs Armor Use
Arcane slots: 1 of 3 used
```
<!-- end generated: equipment-example -->

## Bonuses

A bonus is one of: CM, mitigation, max hearts, an extra die (such as 1d6), extra slots of a kind (such as +1 Back), extra arcane slots, an allowance for a rarity (such as +1 Legendary), a permission (Weapon Use, Ranged Weapon Use, Armor Use, Dual Wielding), **extra damage** in hearts, with a type such as fire or none, or an **effect**: a resistance, an immunity or a CR bonus, in your own words (such as an immunity to fall damage).

- **Weapons, armor, items and allies** get their bonuses as you add them, under **Bonuses (optional)** in the form (tap **Add a bonus** for each), or later on their own page, under **Bonuses**. They count only while the entry is equipped, or for an ally or an item that isn't arcane, while it's active. An item that isn't arcane is active unless you untick **Active** in its form, so its bonuses count while you carry it.
- **Titles** get theirs on the Titles screen. A title for all your characters adds its bonuses to each of them; one character's title, only to that character.
- **Skills** bring their bonuses from the skill list. They always count.
- **Manual bonuses**, on the character's page, are for anything the app can't see, such as a DM's ruling. Each has a reason, and always counts.

A bonus with a **condition**, such as "vs Evil" or "ranged weapons only", is *situational*: it's listed, but never added in. Some skills grow one die or bonus over several skills (such as a Holy Die); only the largest is used, and it stays situational unless a skill makes it always count.

Effects aren't totals: the character's page lists the ones that count under **Effects**, above its notes, each with where it comes from.

A weapon's extra damage, such as a sword's +2 hearts, is a bonus on the weapon like any other: add it under **Bonuses** on the weapon's page. It counts while the weapon is equipped, so two equipped weapons each add their own. Extra damage typed into a weapon's own field in an earlier version of the app isn't used any more: add it again as a bonus.

Trading, unequipping or deleting a source takes its bonuses away at once.

## Totals

The character's page shows its totals, worked out again after every change:

- the **class bonus**, under its own name: Combat Bonus (Warrior), Arcane Bonus (Mage) or Stealth Bonus (Rogue). From level 10 a Rogue's Stealth Bonus is dice plus a number, such as 1d4 + 3, and it's always shown that way on its own line. Only its number counts in CM, so CM's lines show "Stealth Bonus 3 (its 1d4 is in the combat dice)";
- **CM**: the class bonus's number plus every CM bonus that counts, with a line for each kind of source: class bonus, Armor, Weapons, Skills, Ally, Items, Titles, Other (manual bonuses);
- **Mitigation**, the hearts taken off each hit, and **Max hearts**, from the level chart plus bonuses;
- the **combat dice**: the level chart's, then each extra die with where it comes from. A Rogue's Stealth Bonus dice are rolled with them;
- **Damage**: a base of 1 heart plus every extra damage bonus that counts, whatever its type, with a line for each. Situational extra damage, such as a skill used once a combat, is listed apart and not added in. A few skills add damage that isn't a set number of hearts, such as a die's worth once a combat or a heart for each stack of poison; they're listed there too, worded as the skill gives them.

Tap **Where CM comes from** (or mitigation, or max hearts) to see every bonus in it: its source, the kind of source and the amount, with situational bonuses listed apart. For the guide's made-up sample character:

<!-- generated: totals-example -->
```text
Arcane Bonus 3
CM 6
  Arcane Bonus 3, Items 2, Titles 1
Mitigation 1
  Armor 1
Max hearts 4
  Level chart 3, Other 1
Combat dice 1d20 + 1d6 (Moonlit Lantern)
Damage 2 hearts
  base 1, +1 heart fire (Title: Keeper of the Lanterns)
  Situational, not added in: +2 hearts (Manual bonus: DM ruling, made-up faire, vs Undead)
```

**Where CM comes from:**

- Arcane Bonus · Class bonus · +3
- Moonlit Lantern · Items · +2
- Keeper of the Lanterns · Titles · +1

**Situational, not added in:**

- Starglass Circlet · Armor · +1 · vs Undead
<!-- end generated: totals-example -->

## Over-limit alerts

Losing a bonus can leave a character with more equipped than it's now allowed: for example, trading the item that gave a second Back slot, moving a title to another character, or lowering the level. The app never unequips anything itself. Instead the character's page and its equipment page show an alert, naming the slot (or arcane slots, or a rarity such as Legendary), how many are equipped and allowed, and the bonus that was lost where the app knows it. For the sample character, after trading an item that gave an extra slot:

<!-- generated: alert-example -->
> Back: 2 equipped, 1 allowed. The extra slot came from Wayfarer's Sash, which you traded.
<!-- end generated: alert-example -->

Nothing more can be equipped there until you unequip enough to clear the alert.

Your characters list marks each character with an alert ("Over-limit alert"), so you can see who needs attention without opening each one. A title is the only change that can give an alert to characters other than the one you're changing: when moving a title, removing it, or removing one of its bonuses leaves characters over a limit, the message names them, each a link to their page. For example, after moving a title away from the sample character:

<!-- generated: new-alerts-example -->
> Saved. Mirela now has an over-limit alert.
<!-- end generated: new-alerts-example -->
