# Troubleshooting

reviewed: 2026-12-19

Every refusal and warning the app shows, and what to do about it.

## Any text

- **"The … has a broken character, such as half of an emoji":** text pasted from elsewhere can be cut off in the middle of an emoji. Delete the odd character at the cut, or type the text again.
- **"The … can be at most … characters":** each field has a length limit. Shorten the text; long details fit in the notes.
- **A count such as "95 of 100 characters" under a field:** the field is close to its length limit, and stops taking text at it. Text pasted past the limit is cut there, so if the count shows the limit ("100 of 100 characters"), check the end of what you pasted; long details fit in the notes.

## Signing up and signing in

- **"Sign-up is closed for now. Try again later.":** the maintainer has stopped new sign-ups for a while. Try again later. If you already have an account, choose **Sign in** instead: signing in still works. If you see it on the sign-in screen after choosing Google, that Google account has no account here: sign in the way you signed up, with your email or the Google account you used then.
- **Nothing can be saved:** an email account must be verified first. Open the link in the email the app sent, then choose **I've verified it**. **Send the email again** sends a new one.
- **"Your account couldn't be finished: the server refused it":** your sign-in is verified, but the server wouldn't make your account. That's a fault in the app, and it's reported to the maintainer when the app can. Try again later. After signing up with an email, **Sign out** leaves in the meantime; after signing up with Google, the app signs you out.
- **"Finish creating your account":** your email is verified, but this phone didn't keep the display name you chose at sign-up (you signed up on another phone, or reset your password). Choose a display name, accept the terms, and choose **Finish**.
- **"That email and password don't match an account":** check both, or choose **Forgot your password?**.
- **"If there's an account for …, a reset email is on its way", but no email arrives:** check the address in the message is the one you signed up with, and look in your spam folder. If you signed up with Google, there's no password to reset: choose **Sign in with Google**.
- **"That doesn't look like an email address":** check the address for a typo, such as a missing part after the @.
- **"There's already an account with that email":** you've signed up before. Sign in instead, or choose **Forgot your password?**.
- **"There's no account for that Google account yet":** choose **Create an account** and sign up with Google there.
- **"Google sign-in was closed before it finished"** or **"The browser blocked the Google sign-in window":** try again; if the window is blocked, allow pop-ups for the app in the browser's settings.
- **"Too many tries":** sign-in pauses after many wrong passwords. Wait a few minutes, then try again, or choose **Forgot your password?**.
- **"No signal":** signing in, creating an account and **Forgot your password?** need signal. Try again once you're connected.
- **"Choose a longer password: at least 12 characters":** a password needs at least 12 characters. Spaces count, so a few words together make a good one.
- **"Passwords now need at least 12 characters":** first check you typed the whole password. If you did, it was set before the 12-character minimum. Choose **Forgot your password?** and follow the email to set a longer one. Signing in with Google isn't affected.
- **"Couldn't reach Google":** the app couldn't load Google sign-in, so your phone may have no route to Google just now. Close the app fully and open it again to retry. If your account has an email address and password, signing in with those still works.

## Your account

- **Deleting your account is greyed out:** type your display name exactly as it's shown, capitals included.
- **"For your safety, sign out and sign in again, then try once more":** deleting your account needs a recent sign-in. Sign out, sign in again, and delete it straight away.

## Characters

- **"You already have a character called …":** your characters must have different names, ignoring capitals. Choose another name, or rename the other character first.
- **"An account can have at most 10 characters, retired ones included":** retired characters count too, so retiring one doesn't make room. Delete one you no longer need first.
- **Deleting is greyed out:** type the character's name exactly as it's shown, capitals included.
- **"… is already a …":** a class correction must pick a different class.
- **A level the app won't take:** a level is from 1 up to the highest level in the level chart.

## Inventory

- **"A link must be a web address":** a link with an entry you gained starts with `http://` or `https://`, such as the address of a post in Discord's rewards channel.
- **"It's too late to undo … has changed since":** **Undo** after deleting an entry lasts until you make another change to that character on this phone. After that, add the entry again.
- **"That use … was restored already":** each use can be restored once.
- **"… is no longer in the inventory":** a use can't be restored once the rest of the entry was deleted. Add it again instead.
- **"… is already at the most a quantity can be":** a quantity goes up to 9,999, so a use can't be restored past it.
- **"… added, but inactive"** or **"Saved, but inactive":** an item that isn't arcane counts toward its rarity's limit while it's active, and that limit is reached, or the character is below the rarity's minimum level. The app gives the reason. Untick **Active** on another item of that rarity, or unequip one, then tick **Active** on this one. See [Permissions and rarity](permissions-and-rarity.md).
- **"Saved, and unequipped":** you changed the rarity of something equipped, and the character can't hold another of that rarity: its limit is reached, or the character is below the rarity's minimum level. The edit is kept. Equip it again once there's room, as above.
- **"… can't be made active":** ticking **Active** on an item would go over its rarity's limit, or the character is below the rarity's minimum level. The reason follows; free the limit first, as above.

## Equipping

When equipping is refused, nothing changes, and the app says why. See [Equipping and totals](equipping-and-totals.md).

- **Wrong slot** ("… fits Chest, not Back"): armor goes only in the slot it fits; a one-handed weapon in the Main hand or the Off hand; a two-handed weapon in both hands; an arcane item in an arcane slot. If the entry's slot or hands are wrong, edit the entry. A slot the game no longer uses takes nothing new.
- **Slot full** ("Back is full: … is in it"): every slot of that kind is taken. Unequip what's there first, or add a grant if something gives the character another slot of that kind.
- **Hands not free** ("… needs both hands free"): a two-handed weapon needs both hands empty. Unequip what's in them. For a one-handed weapon, "Both hands are full: …" says what's in each hand.
- **Two shields** ("a character can't hold two shields"): until the DMs answer, a character holds one shield at most.
- **Not arcane** ("… isn't arcane, so it can't go in an arcane slot"): only arcane items go in arcane slots. If the item is arcane, edit it and tick **Arcane**.
- **Arcane full** ("Arcane slots are full: 4 of 4 used"): unequip another arcane item first. A character gains arcane slots from the level chart and from grants.
- **Over limit** ("Back: 2 equipped, 1 allowed. Unequip 1 to clear the alert."): the character lost a grant, or two of your phones equipped the same slot without signal, so more is equipped there than it's now allowed. Nothing more goes in until you unequip enough. For a rarity it reads "Legendary: 2 equipped or active, 1 allowed. Unequip or make inactive 1 to clear the alert.": unequip one, or untick **Active** on one.
- **Rarity limit** ("Legendary allows 1 equipped or active at once, and … is"): the character already has as many of that rarity equipped or active as it's allowed. Unequip one, or untick **Active** on one, first. An allowance grant, such as from a skill, raises the limit. See [Permissions and rarity](permissions-and-rarity.md).
- **Rarity level** ("… items need level …, and … is level …"): the character's level is below the rarity's minimum. It can be equipped once the character reaches that level.
- **Cannot equip** ("… can't be equipped"): consumables, components, skills and items that aren't arcane are never equipped. Familiars, allies and items that aren't arcane are made active instead, in their own form.
- **Already equipped** ("… is already equipped in …"): an entry is in one place at a time. Unequip it first to move it.

## Permission warnings

A permission warning never stops you equipping: DMs sometimes allow it. The entry is equipped, and stays marked "Needs …" while the character lacks the permission. Add the skill that gives it, if the character has it, or a manual grant on the character's page if a DM allows it. See [Permissions and rarity](permissions-and-rarity.md).

- **Needs Weapon Use:** any weapon needs Weapon Use.
- **Needs Ranged Weapon Use:** a ranged weapon, such as a bow, needs it as well as Weapon Use.
- **Needs Armor Use:** armor and shields need Armor Use.
- **Needs Dual Wielding:** a weapon in the Off hand needs Dual Wielding, even with nothing in the Main hand. If you hold only one weapon, unequip it and equip it in the Main hand. A two-handed weapon doesn't need it.
- **A mark appeared without equipping anything:** the character lost the permission: a skill or grant was removed, or a title moved to another character. Adding it back clears the mark.

## Grants

- **"… isn't a kind of grant"** or **"… doesn't have a …":** choose the kind again; each kind has its own fields.
- **A grant's amount** is a whole number of 1 or more (at most 10 slots in one grant). An extra die is written like `1d6`.
- **"… entries can't have grants":** only weapons, armor, items and familiars or allies have grants. Skills bring theirs from the skill list.
- **"… can have at most 50 grants":** one entry, title or manual grant holds at most 50, and a character at most 50 manual grants.
- **A manual grant needs a reason,** such as "DM ruling, Faire 2026".

## Without signal

- **"The server refused the character …, so it's been undone on this phone":** while this phone was offline, another of your phones gave a character the same name and reached the server first. The character from this phone, with anything added to it here, wasn't kept. Add it again under another name.
- **"The server refused a change …":** the change didn't reach your account. Make it again with signal.
- **Changes waiting:** the bar at the top counts changes not yet sent. They go when there's signal; keep the app open for a moment once you're back online, until the bar says **All changes sent.**

## New versions

- **"A new version is ready":** tap **Reload** to switch to it, once you've saved anything you're typing.
- **Something new isn't there yet:** the app looks for a new version only with signal. Open it with signal, or bring it back from the background, and wait for the bar.
- **The app stopped with an error:** once a fixed version comes out, the app switches to it by itself, while it's open with signal.

## Skill warnings

Warnings never stop you adding a skill: DMs sometimes allow these. Check with your DM if you're not sure.

- **Missing prerequisite:** a skill it needs isn't on the character ("needs …"). Add the prerequisite first if the character has it.
- **Another class:** the skill is from another class's tree.
- **Entry level:** the character's level is below the tree's entry level.
- **Already has it:** the character has the skill already and can't take it again, or has taken it as often as it allows.
- **Not in the list:** skills that aren't in the list can't be added. Use **Not listed? Tell the maintainer** in the skill picker.
- **"… was removed since: bring it back first to undo accepting":** after accepting a replaced skill on this phone, the new skill was removed on another of your phones, so **Undo** can't swap back yet. Undo the removal on that phone first, then undo accepting here; or add the old skill again by hand. See [Skills](skills.md).

## Importing

- **"The file is over 5 MB":** split it into smaller files and import each.
- **A list of problems:** the file isn't imported. Each problem names the character and entry it's about; fix the file and choose it again. See [Importing](importing.md).
- **"Importing needs signal":** choosing a file without signal shows this instead of the preview. Choose it again once you're connected.

## Reporting a problem

If something here doesn't help, tell the maintainer: choose **Send a report** on your account page, or **Not listed? Tell the maintainer** in the skill picker for a missing or wrong skill. Pick the kind of report (missing or wrong skill, bug, idea, or account problem), write a subject and what happened, and name the character if it's about one. The app shows the report's number, which the maintainer can refer to.

- You can send up to 15 reports a day. The day starts at midnight UTC (for example, 7 PM in Chicago in summer), so a refusal says when you can send more, in your own time.
- A report counts on the day you write it, even if it's sent after midnight. One written without signal more than a day before it's sent counts on the day it's sent; the app does that by itself.
- A report written without signal is sent when signal returns. If that day already has 15, or your phone's clock is more than a day out, the app says "The server refused a change to a report": send it again another day, or set the phone's clock right.
- An account problem isn't posted anywhere: the maintainer is told only its number and ID.
- Other reports are tracked by their kind, number, ID and the app's version, never by what you wrote; the maintainer reads what you wrote in the app's database.
