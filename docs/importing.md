# Importing

reviewed: 2026-12-05

Import adds characters, entries, manual grants and titles to your account from a JSON file: a [JSON export](search-and-export.md#the-json-export) from this app, or a file filled in by hand or with an AI assistant. Nothing in your account is removed or changed except quantities, and nothing is stored until you've seen what the import will do and tapped **Import**.

## Importing a file

1. On your account page, tap **Print or export**.
2. Under **Import**, choose the file. It can be up to 5 MB.
3. The app checks the whole file first. If anything in it is wrong, it lists every problem, naming the character and entry each belongs to (for example "Wren, Short Sword: hands must be 1 or 2"), and imports nothing. Fix the file and choose it again.
4. Otherwise it shows what the import will do for each character: what it adds, which quantities change (for example "Healing Potion 3 → 4"), and the titles and manual grants it adds. Tap **Import** to store it.

Importing needs signal, as it stores everything at once. Choosing a file without signal says so.

## What happens to what's already there

- **Characters** match by name, ignoring capitals. A character in the file that you already have is added to: it keeps its own class, level, notes and retired setting. If the file gives a different class, that's a problem, naming both (for example "Wren: the file says Rogue, but Wren is a Mage"): change the file or the character until they match. Other characters are created, and need a class and level.
- **Entries** match by category and name, ignoring capitals and accents. A matching entry takes the file's quantity and keeps everything else; the change is recorded in its history as acquired or used, noted "Import". An entry that isn't there yet is added, unequipped, and recorded as acquired, noted "Import". Two or more of your entries matching one in the file is a problem, as the app can't tell which is meant.
- **Skills** are counted: a skill you have once and the file lists twice is added once more. The preview shows beside each skill the warnings adding it by hand would give (such as a missing prerequisite); they never stop the import. A retired skill is accepted and marked, naming what replaced it if anything did.
- **Items** beyond a rarity's limit, or below its level, are saved inactive, in the file's order, and the preview says why.
- **Manual grants** match by reason, ignoring capitals and accents; a matching one isn't repeated and keeps its own grants. A new one needs at least one grant, as in the app.
- **Titles** match by name, ignoring capitals and accents; a matching one isn't repeated.
- A new character's **history** from the file (as in a backup) is imported as it is. Otherwise the history only gains the "Import" records above.

Importing the same file twice changes nothing the second time. A file listing one thing twice (two characters, entries, titles or manual grants with the same name) is a problem.

## The format

The file is one JSON object. Only names are required; everything else can be left out, and starts as the app's add forms start it. IDs aren't needed. A JSON export has the same format, so a backup imports as it is. Capitals don't matter in the allowed values.

- `formatVersion`: 1. Optional. A file from a newer version of the app is refused: update the app first.
- `characters`: a list. Each has:
  - `character`: the character's `name`, and for a character new to your account its `className` (Warrior, Mage or Rogue) and `level`; optionally its `notes` and `retired` (true or false).
  - `entries`: a list of entries, each with its `category` (weapons, armor, skills, allies, consumables, items or components) and `name`.
  - `manualGrants`: a list, each with its `reason` and its `grants`.
  - `history`: a list of history records, as a JSON export has them. Imported only for a character new to your account.
- `titles`: a list, each with its `name`, and optionally `description`, `earned` (a date such as 2026-11-30), `grants` and `scope`. A title's `scope` gives the character it belongs to by name, as `{"level": "character", "character": "Wren"}`; without one, the title is yours, counting for every character.

A JSON export's `exportedAt`, `profile`, `equipped` and `todo` are accepted but not imported.

Each entry can have `quantity` (1 if left out), `description`, `notes` and `itemFamily`, and depending on its category:

| Category | Fields | Left out |
|---|---|---|
| weapons | `rarity`, `hands` (1 or 2), `range` (melee or ranged), `weaponGroup`, `grants` | one-handed, melee |
| armor | `slotKind` (required), `rarity`, `grants` | |
| skills | `name` as the skill list gives it, or `skillId`; `howGained` (starting, level-up, quest, trained-old-system or other), `levelGained`, `notes` | gained by level-up at the character's level |
| allies | `allyType`, `hearts`, `active`, `grants` | inactive |
| consumables | | |
| items | `rarity`, `arcane`, `active`, `grants` | not arcane, active |
| components | `tier` | |

A skill is listed once for each time it's taken. `rarity` and `slotKind` take the IDs or names in the JSON Schema below.

## The template, the schema and the skill list

The **Import** section offers three files to save:

- **The template**: a file with one made-up example character, to change into your own.
- **The JSON Schema**: the format in a form programs and AI assistants read, listing every allowed value. It covers everything a JSON export holds, so a backup fits it too.
- **The skill list**: the name of every skill a file can name, with its trees, the classes those trees are open to, and how many times it can be taken.

### The template

<!-- generated: import-template -->
```json
{
  "formatVersion": 1,
  "characters": [
    {
      "character": {
        "name": "Tamsin Reed",
        "className": "Warrior",
        "level": 1,
        "notes": "An example: change or remove it."
      },
      "entries": [
        {
          "category": "weapons",
          "name": "Longsword",
          "hands": 1,
          "range": "melee",
          "weaponGroup": "Blades"
        },
        {
          "category": "armor",
          "name": "Leather Jerkin",
          "slotKind": "chest"
        },
        {
          "category": "skills",
          "name": "Weapon Use",
          "howGained": "level-up",
          "levelGained": 1
        },
        {
          "category": "allies",
          "name": "Pip",
          "allyType": "Familiar",
          "hearts": 2,
          "active": false
        },
        {
          "category": "consumables",
          "name": "Healing Potion",
          "quantity": 3
        },
        {
          "category": "items",
          "name": "Lucky Coin",
          "arcane": false,
          "notes": "Found on the road north."
        },
        {
          "category": "components",
          "name": "Iron Filings",
          "quantity": 5
        }
      ],
      "manualGrants": [
        {
          "reason": "Blessing from a quest",
          "grants": [
            {
              "kind": "hearts",
              "amount": 1
            }
          ]
        }
      ]
    }
  ],
  "titles": [
    {
      "name": "Friend of the Road",
      "description": "An example title.",
      "scope": {
        "level": "character",
        "character": "Tamsin Reed"
      }
    }
  ]
}
```
<!-- end generated: import-template -->

### The JSON Schema

<!-- generated: import-schema -->
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "AWT Inventory import file",
  "type": "object",
  "required": [
    "characters"
  ],
  "additionalProperties": false,
  "properties": {
    "formatVersion": {
      "const": 1
    },
    "exportedAt": {
      "type": "string",
      "format": "date-time",
      "description": "Set by the export; not imported."
    },
    "profile": {
      "type": "object",
      "description": "Set by the export; not imported."
    },
    "characters": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "character"
        ],
        "additionalProperties": false,
        "properties": {
          "character": {
            "type": "object",
            "required": [
              "name"
            ],
            "additionalProperties": false,
            "properties": {
              "id": {
                "type": "string",
                "description": "Set by the export; not needed in a new file."
              },
              "name": {
                "type": "string",
                "minLength": 1
              },
              "className": {
                "enum": [
                  "Warrior",
                  "Mage",
                  "Rogue"
                ],
                "description": "Needed for a character new to the account."
              },
              "level": {
                "type": "integer",
                "minimum": 1,
                "description": "Needed for a character new to the account."
              },
              "notes": {
                "type": "string"
              },
              "retired": {
                "type": "boolean"
              }
            }
          },
          "entries": {
            "type": "array",
            "items": {
              "oneOf": [
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "weapons"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    },
                    "rarity": {
                      "enum": [
                        "epic",
                        "legendary",
                        "divine",
                        "mythic"
                      ]
                    },
                    "hands": {
                      "enum": [
                        1,
                        2
                      ],
                      "default": 1
                    },
                    "range": {
                      "enum": [
                        "melee",
                        "ranged"
                      ],
                      "default": "melee"
                    },
                    "weaponGroup": {
                      "type": "string"
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name",
                    "slotKind"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "armor"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    },
                    "rarity": {
                      "enum": [
                        "epic",
                        "legendary",
                        "divine",
                        "mythic"
                      ]
                    },
                    "slotKind": {
                      "enum": [
                        "head",
                        "chest",
                        "shoulder",
                        "neck",
                        "back",
                        "glove-arm",
                        "ring-right",
                        "ring-left",
                        "pants",
                        "belt",
                        "boot",
                        "relic",
                        "main-hand",
                        "off-hand"
                      ]
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category"
                  ],
                  "anyOf": [
                    {
                      "required": [
                        "name"
                      ]
                    },
                    {
                      "required": [
                        "skillId"
                      ]
                    }
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "skills"
                    },
                    "name": {
                      "type": "string",
                      "description": "The skill's name, as the skill list gives it."
                    },
                    "skillId": {
                      "type": "string"
                    },
                    "howGained": {
                      "enum": [
                        "starting",
                        "level-up",
                        "quest",
                        "trained-old-system",
                        "other"
                      ],
                      "default": "level-up"
                    },
                    "levelGained": {
                      "type": "integer",
                      "minimum": 1
                    },
                    "notes": {
                      "type": "string"
                    },
                    "quantity": {
                      "const": 1
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "allies"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    },
                    "allyType": {
                      "type": "string"
                    },
                    "hearts": {
                      "type": "integer",
                      "minimum": 0
                    },
                    "active": {
                      "type": "boolean",
                      "default": false
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "consumables"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "items"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    },
                    "rarity": {
                      "enum": [
                        "epic",
                        "legendary",
                        "divine",
                        "mythic"
                      ]
                    },
                    "arcane": {
                      "type": "boolean",
                      "default": false
                    },
                    "active": {
                      "type": "boolean",
                      "default": true
                    }
                  }
                },
                {
                  "type": "object",
                  "required": [
                    "category",
                    "name"
                  ],
                  "additionalProperties": false,
                  "properties": {
                    "id": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "characterId": {
                      "type": "string",
                      "description": "Set by the export; not needed in a new file."
                    },
                    "category": {
                      "const": "components"
                    },
                    "name": {
                      "type": "string",
                      "minLength": 1
                    },
                    "quantity": {
                      "type": "integer",
                      "minimum": 1,
                      "default": 1
                    },
                    "description": {
                      "type": "string"
                    },
                    "notes": {
                      "type": "string"
                    },
                    "itemFamily": {
                      "type": "string"
                    },
                    "grants": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "required": [
                          "kind"
                        ],
                        "additionalProperties": false,
                        "properties": {
                          "id": {
                            "type": "string",
                            "description": "Set by the export; not needed in a new file."
                          },
                          "kind": {
                            "enum": [
                              "cm",
                              "mitigation",
                              "hearts",
                              "die",
                              "slots",
                              "arcane-slots",
                              "allowance",
                              "permission",
                              "extra-damage",
                              "effect"
                            ]
                          },
                          "amount": {
                            "type": "integer",
                            "minimum": 1
                          },
                          "die": {
                            "type": "string",
                            "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                          },
                          "slotKind": {
                            "enum": [
                              "head",
                              "chest",
                              "shoulder",
                              "neck",
                              "back",
                              "glove-arm",
                              "ring-right",
                              "ring-left",
                              "pants",
                              "belt",
                              "boot",
                              "relic",
                              "main-hand",
                              "off-hand"
                            ]
                          },
                          "rarity": {
                            "enum": [
                              "epic",
                              "legendary",
                              "divine",
                              "mythic"
                            ]
                          },
                          "permission": {
                            "enum": [
                              "weapon-use",
                              "ranged-weapon-use",
                              "armor-use",
                              "dual-wielding"
                            ]
                          },
                          "damageType": {
                            "type": "string"
                          },
                          "effect": {
                            "enum": [
                              "resistance",
                              "immunity",
                              "cr-bonus"
                            ]
                          },
                          "text": {
                            "type": "string"
                          },
                          "condition": {
                            "type": "string"
                          }
                        }
                      }
                    },
                    "tier": {
                      "type": "string"
                    }
                  }
                }
              ]
            }
          },
          "equipped": {
            "type": "array",
            "description": "Set by the export; not imported: imported entries come in unequipped.",
            "items": {
              "type": "object",
              "properties": {
                "entryId": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "slot": {
                  "type": "string"
                }
              }
            }
          },
          "manualGrants": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "reason"
              ],
              "additionalProperties": false,
              "properties": {
                "id": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "reason": {
                  "type": "string",
                  "minLength": 1
                },
                "grants": {
                  "type": "array",
                  "items": {
                    "type": "object",
                    "required": [
                      "kind"
                    ],
                    "additionalProperties": false,
                    "properties": {
                      "id": {
                        "type": "string",
                        "description": "Set by the export; not needed in a new file."
                      },
                      "kind": {
                        "enum": [
                          "cm",
                          "mitigation",
                          "hearts",
                          "die",
                          "slots",
                          "arcane-slots",
                          "allowance",
                          "permission",
                          "extra-damage",
                          "effect"
                        ]
                      },
                      "amount": {
                        "type": "integer",
                        "minimum": 1
                      },
                      "die": {
                        "type": "string",
                        "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                      },
                      "slotKind": {
                        "enum": [
                          "head",
                          "chest",
                          "shoulder",
                          "neck",
                          "back",
                          "glove-arm",
                          "ring-right",
                          "ring-left",
                          "pants",
                          "belt",
                          "boot",
                          "relic",
                          "main-hand",
                          "off-hand"
                        ]
                      },
                      "rarity": {
                        "enum": [
                          "epic",
                          "legendary",
                          "divine",
                          "mythic"
                        ]
                      },
                      "permission": {
                        "enum": [
                          "weapon-use",
                          "ranged-weapon-use",
                          "armor-use",
                          "dual-wielding"
                        ]
                      },
                      "damageType": {
                        "type": "string"
                      },
                      "effect": {
                        "enum": [
                          "resistance",
                          "immunity",
                          "cr-bonus"
                        ]
                      },
                      "text": {
                        "type": "string"
                      },
                      "condition": {
                        "type": "string"
                      }
                    }
                  }
                }
              }
            }
          },
          "history": {
            "type": "array",
            "description": "A character's history, newest first: imported only with a character new to the account.",
            "items": {
              "type": "object",
              "required": [
                "event",
                "date",
                "enteredAt",
                "summary"
              ],
              "additionalProperties": false,
              "properties": {
                "id": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "characterId": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "event": {
                  "enum": [
                    "acquired",
                    "used",
                    "restored",
                    "traded",
                    "given-away",
                    "level-changed",
                    "class-corrected",
                    "received"
                  ]
                },
                "date": {
                  "type": "string",
                  "format": "date-time"
                },
                "enteredAt": {
                  "type": "string",
                  "format": "date-time"
                },
                "entryId": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "entryName": {
                  "type": "string"
                },
                "category": {
                  "enum": [
                    "weapons",
                    "armor",
                    "skills",
                    "allies",
                    "consumables",
                    "items",
                    "components"
                  ]
                },
                "snapshot": {
                  "type": "object",
                  "description": "The entry as it was when it left the inventory."
                },
                "quantity": {
                  "type": "integer",
                  "minimum": 0
                },
                "note": {
                  "type": "string"
                },
                "source": {
                  "type": "string"
                },
                "link": {
                  "type": "string",
                  "format": "uri"
                },
                "restores": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "change": {
                  "type": "object",
                  "properties": {
                    "from": {
                      "type": [
                        "integer",
                        "string"
                      ]
                    },
                    "to": {
                      "type": [
                        "integer",
                        "string"
                      ]
                    }
                  }
                },
                "summary": {
                  "type": "string",
                  "minLength": 1
                }
              }
            }
          }
        }
      }
    },
    "titles": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "name"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string",
            "description": "Set by the export; not needed in a new file."
          },
          "name": {
            "type": "string",
            "minLength": 1
          },
          "description": {
            "type": "string"
          },
          "earned": {
            "type": "string",
            "format": "date"
          },
          "grants": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "kind"
              ],
              "additionalProperties": false,
              "properties": {
                "id": {
                  "type": "string",
                  "description": "Set by the export; not needed in a new file."
                },
                "kind": {
                  "enum": [
                    "cm",
                    "mitigation",
                    "hearts",
                    "die",
                    "slots",
                    "arcane-slots",
                    "allowance",
                    "permission",
                    "extra-damage",
                    "effect"
                  ]
                },
                "amount": {
                  "type": "integer",
                  "minimum": 1
                },
                "die": {
                  "type": "string",
                  "pattern": "^[1-9]\\d?d[1-9]\\d{0,2}$"
                },
                "slotKind": {
                  "enum": [
                    "head",
                    "chest",
                    "shoulder",
                    "neck",
                    "back",
                    "glove-arm",
                    "ring-right",
                    "ring-left",
                    "pants",
                    "belt",
                    "boot",
                    "relic",
                    "main-hand",
                    "off-hand"
                  ]
                },
                "rarity": {
                  "enum": [
                    "epic",
                    "legendary",
                    "divine",
                    "mythic"
                  ]
                },
                "permission": {
                  "enum": [
                    "weapon-use",
                    "ranged-weapon-use",
                    "armor-use",
                    "dual-wielding"
                  ]
                },
                "damageType": {
                  "type": "string"
                },
                "effect": {
                  "enum": [
                    "resistance",
                    "immunity",
                    "cr-bonus"
                  ]
                },
                "text": {
                  "type": "string"
                },
                "condition": {
                  "type": "string"
                }
              }
            }
          },
          "scope": {
            "type": "object",
            "properties": {
              "level": {
                "enum": [
                  "player",
                  "character"
                ]
              },
              "character": {
                "type": "string",
                "description": "The character's name, for a character's title."
              },
              "characterId": {
                "type": "string",
                "description": "Set by the export: the character's id in the file."
              }
            }
          }
        }
      }
    },
    "todo": {
      "type": "array",
      "description": "Set by the export; not imported."
    }
  }
}
```
<!-- end generated: import-schema -->

### The skill list

<!-- generated: import-skills -->
| Skill | Trees | Classes | Times it can be taken |
|---|---|---|---|
| Weapon Use | Warrior, Rogue, Cleric | Warrior, Mage, Rogue | 1 |
| Ranged Weapon Use | Warrior, Rogue | Warrior, Rogue | 1 |
| Ranged Training | Warrior, Rogue | Warrior, Rogue | 1 |
| Attack Tactics | Warrior, Swashbuckler | Warrior, Rogue | 1 |
| Disarm | Warrior, Swashbuckler | Warrior, Rogue | 1 |
| Sunder | Warrior, Swashbuckler | Warrior, Rogue | 1 |
| Press | Warrior | Warrior | 1 |
| Over Press | Warrior | Warrior | 1 |
| Strength Training | Warrior | Warrior | 1 |
| Strength Conditioning | Warrior | Warrior | 1 |
| Strength Mastery | Warrior | Warrior | 1 |
| True Warrior | Warrior | Warrior | 1 |
| Armor Use | Warrior, Battlecaster | Warrior, Mage | 1 |
| Defensive Tactics | Warrior, Swashbuckler | Warrior, Rogue | 1 |
| Vigor | Warrior | Warrior | 1 |
| Resilience | Warrior | Warrior | 1 |
| Mettle | Warrior | Warrior | 1 |
| Toughness | Warrior | Warrior | 5 |
| Poise | Warrior | Warrior | 1 |
| Defend | Warrior | Warrior | 1 |
| Parry | Warrior, Swashbuckler | Warrior, Rogue | 1 |
| Stalwart | Warrior | Warrior | 1 |
| True Guardian | Warrior | Warrior | 1 |
| Bounty Hunter | Warrior | Warrior | 1 |
| Trophy Taker | Warrior | Warrior | 1 |
| Hamstring | Warrior | Warrior | 1 |
| Dual Wielding | Warrior, Rogue, Battlecaster | Warrior, Mage, Rogue | 1 |
| Weapon Focus | Warrior | Warrior | 1 |
| Fend | Warrior, Rogue | Warrior, Rogue | 1 |
| Improved Weapon Focus | Warrior | Warrior | 1 |
| Weapon Focus Mastery | Warrior | Warrior | 1 |
| Knowledge | Mage | Mage | 1 |
| Lore | Mage | Mage | 1 |
| Elemental Magic | Mage | Mage | 1 |
| Enchant | Mage | Mage | 1 |
| Light | Mage | Mage | 1 |
| Mage Screen | Mage | Mage | 1 |
| Daylight | Mage | Mage | 1 |
| Mage Armor | Mage | Mage | 1 |
| Find Familiar | Mage | Mage | 1 |
| Arcane Wisdom | Mage | Mage | 5 |
| Haste | Mage | Mage | 1 |
| Counterspell | Mage | Mage | 1 |
| Weaken | Mage | Mage | 1 |
| Overchannel | Mage | Mage | 1 |
| Mage Bolt | Mage | Mage | 1 |
| Power Surge | Mage | Mage | 1 |
| Power Blitz | Mage | Mage | 1 |
| Power Overload | Mage | Mage | 1 |
| Power Beam | Mage | Mage | 1 |
| Spell Focus | Mage | Mage | 1 |
| Lesser Recovery | Mage | Mage | 1 |
| Recovery | Mage | Mage | 1 |
| Greater Recovery | Mage | Mage | 1 |
| Immolation | Mage | Mage | 1 |
| Pickpocket | Rogue | Rogue | 1 |
| Stroke of Luck | Rogue, Swashbuckler | Warrior, Rogue | 1 |
| Rogue's Touch | Rogue | Rogue | 1 |
| Fortunate | Rogue | Rogue | 1 |
| Never Tell Me The Odds | Rogue | Rogue | 1 |
| Nimble | Rogue | Rogue | 1 |
| Dodge | Rogue | Rogue | 1 |
| Dodge II | Rogue | Rogue | 1 |
| Dodge III | Rogue | Rogue | 1 |
| Evasion | Rogue, Swashbuckler | Warrior, Rogue | 1 |
| Balance | Rogue | Rogue | 1 |
| Precise Strike | Rogue | Rogue | 1 |
| Deadly Aim | Rogue | Rogue | 1 |
| Severe Wound | Rogue | Rogue | 1 |
| Critical Wound | Rogue | Rogue | 1 |
| Deadly Wound | Rogue | Rogue | 1 |
| Sneak Attack | Rogue | Rogue | 1 |
| Cunning Hide | Rogue | Rogue | 1 |
| Shadow Strike | Rogue | Rogue | 1 |
| Two as One | Battlecaster | Warrior, Mage | 1 |
| Swirl of Steel & Magic | Battlecaster | Warrior, Mage | 1 |
| Arcane Weapon | Battlecaster | Warrior, Mage | 1 |
| Arcane Training | Battlecaster | Warrior, Mage | 5 |
| Martial Training | Battlecaster | Warrior, Mage | 5 |
| War Magus | Battlecaster | Warrior, Mage | 1 |
| Arcane Shield | Battlecaster | Warrior, Mage | 1 |
| Reflect Spell | Battlecaster | Warrior, Mage | 1 |
| Arcane Armor | Battlecaster | Warrior, Mage | 1 |
| Arcane Extension | Battlecaster | Warrior, Mage | 1 |
| Magister Belli et Magia | Battlecaster | Warrior, Mage | 1 |
| Berserk | Berserker | Warrior | 1 |
| Bloodlust | Berserker | Warrior | 1 |
| Rage | Berserker | Warrior | 1 |
| Battle Scars | Berserker | Warrior | 1 |
| Battle Scars II | Berserker | Warrior | 1 |
| Battle Scars III | Berserker | Warrior | 1 |
| Wild Strike | Berserker | Warrior | 1 |
| Battle Fury | Berserker | Warrior | 1 |
| Battlecraze | Berserker | Warrior | 1 |
| Intimidate | Berserker | Warrior | 1 |
| Intimidate II | Berserker | Warrior | 1 |
| Bloodrage | Berserker | Warrior | 1 |
| Bloodrage II | Berserker | Warrior | 1 |
| Bloodrage III | Berserker | Warrior | 1 |
| Death Throes | Berserker | Warrior | 1 |
| Vow of Knighthood | Holy Knight | Warrior | 1 |
| Turn Undead (Holy Knight) | Holy Knight | Warrior | 1 |
| Destroy Undead | Holy Knight | Warrior | 1 |
| Sacrifice | Holy Knight | Warrior | 1 |
| Devotion I (Holy Knight) | Holy Knight | Warrior | 1 |
| Devotion II (Holy Knight) | Holy Knight | Warrior | 1 |
| Devotion III (Holy Knight) | Holy Knight | Warrior | 1 |
| Smite | Holy Knight, Cleric | Warrior, Mage | 1 |
| Sanctify Weapon | Holy Knight | Warrior | 1 |
| Holy Aura | Holy Knight | Warrior | 1 |
| Bolstering Aura | Holy Knight | Warrior | 1 |
| Protective Aura | Holy Knight | Warrior | 1 |
| Healing Hands | Holy Knight | Warrior | 1 |
| Revivify | Holy Knight | Warrior | 1 |
| Prayer | Holy Knight | Warrior | 1 |
| Miracle | Holy Knight | Warrior | 1 |
| Champion of Light | Holy Knight | Warrior | 1 |
| Barrage | Ranged | Warrior, Rogue | 1 |
| Long Shot | Ranged | Warrior, Rogue | 1 |
| Prepared Shot | Ranged | Warrior, Rogue | 1 |
| Careful Aim | Ranged | Warrior, Rogue | 1 |
| Ranged Master | Ranged | Warrior, Rogue | 1 |
| Rain | Ranged | Warrior, Rogue | 1 |
| Good Grouping | Ranged | Warrior, Rogue | 1 |
| Expert Precision | Ranged | Warrior, Rogue | 1 |
| Pinning Shot | Ranged | Warrior, Rogue | 1 |
| Withdraw | Ranged | Warrior, Rogue | 1 |
| Tight Grouping | Ranged | Warrior, Rogue | 1 |
| Footwork | Swashbuckler | Warrior, Rogue | 1 |
| Feint | Swashbuckler | Warrior, Rogue | 1 |
| Duelist | Swashbuckler | Warrior, Rogue | 1 |
| Rakish One | Swashbuckler | Warrior, Rogue | 1 |
| Cunning | Swashbuckler | Warrior, Rogue | 1 |
| Panache | Swashbuckler | Warrior, Rogue | 1 |
| Balance II | Acrobat | Rogue | 1 |
| Balance III | Acrobat | Rogue | 1 |
| Master Balance | Acrobat | Rogue | 1 |
| Acrobatics I | Acrobat | Rogue | 1 |
| Acrobatics II | Acrobat | Rogue | 1 |
| Acrobatics III | Acrobat | Rogue | 1 |
| Acro Master | Acrobat | Rogue | 1 |
| Reflexes | Acrobat | Rogue | 1 |
| Legendary Grace | Acrobat | Rogue | 1 |
| Recon | Assassin | Rogue | 1 |
| Stealth Expert | Assassin | Rogue | 1 |
| Slippery | Assassin | Rogue | 1 |
| Poison | Assassin | Rogue | 1 |
| Bolas | Assassin | Rogue | 1 |
| Smoke Bomb | Assassin | Rogue | 1 |
| Darkness | Assassin | Rogue | 1 |
| Cloak of Shadows | Assassin | Rogue | 1 |
| Assassinate | Assassin | Rogue | 1 |
| Deadly Stealth | Assassin | Rogue | 1 |
| Hex | Death | Mage | 1 |
| Curse | Death | Mage | 1 |
| Hex Mark | Death | Mage | 1 |
| Ghoul Touch | Death | Mage | 1 |
| Enfeeble | Death | Mage | 1 |
| Raise Zombie | Death | Mage | 1 |
| Necromancy | Death | Mage | 1 |
| Undead Mastery | Death | Mage | 1 |
| Undead Armor | Death | Mage | 1 |
| Necromancy Mastery | Death | Mage | 1 |
| Raise Skeleton | Death | Mage | 1 |
| Raise Ghoulhulk | Death | Mage | 1 |
| Necromancy Archmage | Death | Mage | 1 |
| Pulse of the Underworld | Death | Mage | 1 |
| Drain Life | Death | Mage | 1 |
| Drain Life II | Death | Mage | 1 |
| Drain Life III | Death | Mage | 1 |
| Infect | Death | Mage | 1 |
| Summon Plague | Death | Mage | 1 |
| Vampiric Grasp | Death | Mage | 1 |
| Vampiric Touch | Death | Mage | 1 |
| Lichdom | Death | Mage | 1 |
| Lesser Elemental | Sorcerer | Mage | 1 |
| Elemental | Sorcerer | Mage | 1 |
| Summoner | Sorcerer | Mage | 1 |
| Greater Elemental | Sorcerer | Mage | 1 |
| Elemental Fury | Sorcerer | Mage | 1 |
| Elemental Mastery (Sorcerer) | Sorcerer | Mage | 1 |
| Sorcery | Sorcerer | Mage | 1 |
| Sorcery Power II | Sorcerer | Mage | 1 |
| Sorcery Power III | Sorcerer | Mage | 1 |
| Sorcery Power IV | Sorcerer | Mage | 1 |
| Sorcery Power V | Sorcerer | Mage | 1 |
| Fire Bolt | Sorcerer | Mage | 1 |
| Ice Spear | Sorcerer | Mage | 1 |
| Lightning Bolt | Sorcerer | Mage | 1 |
| Boulder Throw | Sorcerer | Mage | 1 |
| Blizzard | Sorcerer | Mage | 1 |
| Chain Lightning | Sorcerer | Mage | 1 |
| Fire Storm | Sorcerer | Mage | 1 |
| Earthquake | Sorcerer | Mage | 1 |
| Quicken Spell | Sorcerer | Mage | 1 |
| Sorcerer Archmage | Sorcerer | Mage | 1 |
| Armageddon | Sorcerer | Mage | 1 |
| Shatter | Sorcerer | Mage | 1 |
| Shatter II | Sorcerer | Mage | 1 |
| Infuse Metal | Sorcerer | Mage | 1 |
| Awaken Clay | Worldshaper | Mage | 1 |
| Create Golem | Worldshaper | Mage | 1 |
| Iron Golem | Worldshaper | Mage | 1 |
| Animus | Worldshaper | Mage | 1 |
| Endowment | Worldshaper | Mage | 1 |
| Gust of Wind | Worldshaper | Mage | 1 |
| Wind Wall | Worldshaper | Mage | 1 |
| Deflect | Worldshaper | Mage | 1 |
| Redirect | Worldshaper | Mage | 1 |
| Ward | Worldshaper | Mage | 1 |
| Forcedome | Worldshaper | Mage | 1 |
| Mage Shield | Worldshaper | Mage | 1 |
| Abjurer's Power | Worldshaper | Mage | 1 |
| Protection | Worldshaper | Mage | 1 |
| Circle of Protection | Worldshaper | Mage | 1 |
| Abjurer Archmage | Worldshaper | Mage | 1 |
| Illusions | Worldshaper | Mage | 1 |
| Invisibility | Worldshaper | Mage | 1 |
| Greater Invisibility | Worldshaper | Mage | 1 |
| Time Hop | Worldshaper | Mage | 1 |
| Time Stop | Worldshaper | Mage | 1 |
| Bend Reality | Worldshaper | Mage | 1 |
| Transmutation (Worldshaper) | Worldshaper | Mage | 1 |
| Noise Maker | Thief | Rogue | 1 |
| Trip Up | Thief | Rogue | 1 |
| Hot Pocket | Thief | Rogue | 1 |
| Fast Talk | Thief | Rogue | 1 |
| Bamboozle | Thief | Rogue | 1 |
| Street Smarts | Thief | Rogue | 1 |
| Treasure Hunter | Thief | Rogue | 1 |
| Padfoot | Thief | Rogue | 1 |
| Backstab | Thief | Rogue | 1 |
| Sneak Thief | Thief | Rogue | 1 |
| Guild Connections | Thief | Rogue | 1 |
| Holy Vow | Cleric | Mage | 1 |
| Cure Wounds | Cleric | Mage | 1 |
| Devotion I (Cleric) | Cleric | Mage | 1 |
| Devotion II (Cleric) | Cleric | Mage | 1 |
| Devotion III (Cleric) | Cleric | Mage | 1 |
| Turn Undead (Cleric) | Cleric | Mage | 1 |
| Cure Moderate Wounds | Cleric | Mage | 1 |
| Cure Critical Wounds | Cleric | Mage | 1 |
| Cure Wounds Mass | Cleric | Mage | 1 |
| Calamon's Wrath | Cleric | Mage | 1 |
| Detect Evil | Cleric | Mage | 1 |
| Protection from Evil | Cleric | Mage | 1 |
| Evil Bane | Cleric | Mage | 1 |
| Disrupt Evil | Cleric | Mage | 1 |
| Eradicate Evil | Cleric | Mage | 1 |
| Blessed Recovery | Cleric | Mage | 1 |
| Restore | Cleric | Mage | 1 |
| Cleanse | Cleric | Mage | 1 |
| Purify | Cleric | Mage | 1 |
| Restoring Winds | Cleric | Mage | 1 |
| Sanctify | Cleric | Mage | 1 |
| Holy Nimbus | Cleric | Mage | 1 |
| Holy Bolt | Cleric | Mage | 1 |
| Holy Burst | Cleric | Mage | 1 |
| Calamon's Gift | Cleric | Mage | 1 |
| Assess the Battle | Tactician | Warrior | 1 |
| Push the Advantage | Tactician | Warrior | 1 |
| Charge Ahead | Tactician | Warrior | 1 |
| Fall Back | Tactician | Warrior | 1 |
| Effective Understanding | Tactician | Warrior | 1 |
| Hold Firm | Tactician | Warrior | 1 |
| Hold Fast | Tactician | Warrior | 1 |
| Privilege of Rank: Lieutenant | Tactician | Warrior | 1 |
| Rank: Captain | Tactician | Warrior | 1 |
| Rank: Major | Tactician | Warrior | 1 |
| Rank: Brigadier | Tactician | Warrior | 1 |
| Rank: General | Tactician | Warrior | 1 |
| Rally | Tactician | Warrior | 1 |
| Regroup | Tactician | Warrior | 1 |
| Charge | Tactician | Warrior | 1 |
| Clue by Four | Tactician | Warrior | 1 |
| Get Down | Tactician | Warrior | 1 |
| I said Get Down | Tactician | Warrior | 1 |
| Why we Train | Tactician | Warrior | 1 |
| Know Your Enemy | Tactician | Warrior | 1 |
| Create an Opening | Tactician | Warrior | 1 |
| Remember Your Training | Tactician | Warrior | 1 |
| Poison Adept | Toxicology | Rogue | 1 |
| Weakness Poison | Toxicology | Rogue | 1 |
| Tranquilizer Poison | Toxicology | Rogue | 1 |
| Paralyzing Poison | Toxicology | Rogue | 1 |
| Mix Master | Toxicology | Rogue | 1 |
| Black Adder Poison | Toxicology | Rogue | 1 |
| Wyvern Poison | Toxicology | Rogue | 1 |
| Purple Wurm Poison | Toxicology | Rogue | 1 |
| Poisonous Act | Toxicology | Rogue | 1 |
| Basic Antidote | Toxicology | Rogue | 1 |
| Advanced Antidote | Toxicology | Rogue | 1 |
| Epic Antidote | Toxicology | Rogue | 1 |
| Panacea | Toxicology | Rogue | 1 |
| Poison Master | Toxicology | Rogue | 1 |
| Endurance | Gladiator | Warrior | 1 |
| Man vs. Beast | Gladiator | Warrior | 1 |
| Man vs. Beast 2 | Gladiator | Warrior | 1 |
| Impresario | Gladiator | Warrior | 1 |
| Spectacle | Gladiator | Warrior | 1 |
| Pursuer | Gladiator | Warrior | 1 |
| Retiarius | Gladiator | Warrior | 1 |
| Close Combat | Gladiator | Warrior | 1 |
| In Fighting | Gladiator | Warrior | 1 |
| Immovable Object | Gladiator | Warrior | 1 |
| Push Through | Gladiator | Warrior | 1 |
| Versatility | Gladiator | Warrior | 1 |
| Dimachaerus | Gladiator | Warrior | 1 |
| Brutal | Gladiator | Warrior | 1 |
| Relentless | Gladiator | Warrior | 1 |
| Unstoppable Force | Gladiator | Warrior | 1 |
| True Survivor | Gladiator | Warrior | 1 |
| Halo | Paladin | Warrior | 1 |
| Enhanced Strength | Paladin | Warrior | 1 |
| Divine Strength | Paladin | Warrior | 1 |
| Holy Shield | Paladin | Warrior | 1 |
| Divine Smite | Paladin | Warrior | 1 |
| Divine Retribution | Paladin | Warrior | 1 |
| Demon's Bane | Paladin | Warrior | 1 |
| Constitution | Paladin | Warrior | 1 |
| Holy Defense | Paladin | Warrior | 1 |
| Second Skin | Paladin | Warrior | 1 |
| Divine Crest | Paladin | Warrior | 1 |
| Aura of Defense | Paladin | Warrior | 1 |
| Pure Devotion | Paladin | Warrior | 1 |
| Aura of Hope | Paladin | Warrior | 1 |
| Team Support | Paladin | Warrior | 1 |
| Iron Will | Paladin | Warrior | 1 |
| Divine Instrument | Paladin | Warrior | 1 |
| Authority | Commander | Warrior | 1 |
| Confidence | Commander | Warrior | 1 |
| Strength of will | Commander | Warrior | 1 |
| Rank: Commandant | Commander | Warrior | 1 |
| Commanding Presence | Commander | Warrior | 1 |
| Fall in Line | Commander | Warrior | 1 |
| Inspiring Presence | Commander | Warrior | 1 |
| Rallying Call | Commander | Warrior | 1 |
| Cordon | Commander | Warrior | 1 |
| Strategic Advantage | Commander | Warrior | 1 |
| Coordinated Assault | Commander | Warrior | 1 |
| Lead the Charge | Commander | Warrior | 1 |
| Situational Awareness | Commander | Warrior | 1 |
| Battle Senses | Commander | Warrior | 1 |
| Scorched Earth | Commander | Warrior | 1 |
| Rank: Commander and Chief | Commander | Warrior | 1 |
| Assassin's License | Cutthroat | Rogue | 1 |
| Night Stalker | Cutthroat | Rogue | 1 |
| Vantage Point | Cutthroat | Rogue | 1 |
| Shadow Striker | Cutthroat | Rogue | 1 |
| Intimidating Stance | Cutthroat | Rogue | 1 |
| Studied Mark | Cutthroat | Rogue | 1 |
| Murderous Intent | Cutthroat | Rogue | 1 |
| Rapid Repositioning | Cutthroat | Rogue | 1 |
| Garrote | Cutthroat | Rogue | 1 |
| Dash | Cutthroat | Rogue | 1 |
| Elusive | Cutthroat | Rogue | 1 |
| Overwhelming Speed | Cutthroat | Rogue | 1 |
| Rapid Takedown | Cutthroat | Rogue | 1 |
| Stunning Strike | Cutthroat | Rogue | 1 |
| Blood Lust | Cutthroat | Rogue | 1 |
| Unfair Advantage | Cutthroat | Rogue | 1 |
| Ruthless | Cutthroat | Rogue | 1 |
| Blow Pipe | Poison Master | Rogue | 1 |
| Black Pepper Bomb | Poison Master | Rogue | 1 |
| Poison Gas | Poison Master | Rogue | 1 |
| Contagion | Poison Master | Rogue | 1 |
| Outbreak | Poison Master | Rogue | 1 |
| Lasting Poison | Poison Master | Rogue | 1 |
| Poisoner's Pouch | Poison Master | Rogue | 1 |
| Modify Poison | Poison Master | Rogue | 1 |
| Potent Poison | Poison Master | Rogue | 1 |
| Maximize Poison | Poison Master | Rogue | 1 |
| Poison Identification | Poison Master | Rogue | 1 |
| Apply Poison | Poison Master | Rogue | 1 |
| Apply Poison Mass | Poison Master | Rogue | 1 |
| Entwined Application | Poison Master | Rogue | 1 |
| Built-up Immunity | Poison Master | Rogue | 1 |
| Poison Acceleration | Poison Master | Rogue | 1 |
| Appraising Eye | Acquisitions Agent | Rogue | 1 |
| Reduce the Supply | Acquisitions Agent | Rogue | 1 |
| Due Diligence | Acquisitions Agent | Rogue | 1 |
| Win-Win | Acquisitions Agent | Rogue | 1 |
| Gift of Gab | Acquisitions Agent | Rogue | 1 |
| Silver Tongue | Acquisitions Agent | Rogue | 1 |
| Connoisseur of Coin | Acquisitions Agent | Rogue | 1 |
| Underground Contacts | Acquisitions Agent | Rogue | 1 |
| Create a Demand | Acquisitions Agent | Rogue | 1 |
| Convenient Bounty | Acquisitions Agent | Rogue | 1 |
| Weighted Scales | Acquisitions Agent | Rogue | 1 |
| Expert Negotiator | Acquisitions Agent | Rogue | 1 |
| Market Research | Acquisitions Agent | Rogue | 1 |
| Networking | Acquisitions Agent | Rogue | 1 |
| Art of the Deal | Acquisitions Agent | Rogue | 1 |
| Heads I win Tails you Lose | Acquisitions Agent | Rogue | 1 |
| Alchemy | Alchemist | Mage | 1 |
| Transmutation (Alchemist) | Alchemist | Mage | 1 |
| Alteration | Alchemist | Mage | 1 |
| Transmogrify | Alchemist | Mage | 1 |
| Convert | Alchemist | Mage | 1 |
| Metamorphose | Alchemist | Mage | 1 |
| Fabricate | Alchemist | Mage | 1 |
| Fabricate 2 | Alchemist | Mage | 1 |
| Fabricate 3 | Alchemist | Mage | 1 |
| Careful Fabrication | Alchemist | Mage | 1 |
| Advanced Alchemy | Alchemist | Mage | 1 |
| Quick Fabrication | Alchemist | Mage | 1 |
| VITRIOL | Alchemist | Mage | 1 |
| Master Alchemist | Alchemist | Mage | 1 |
| Albedo | Alchemist | Mage | 1 |
| Rubedo | Alchemist | Mage | 1 |
| Nigredo | Alchemist | Mage | 1 |
| Magnum Opus | Alchemist | Mage | 1 |
| Phylactery | Arch-Lich | Mage | 1 |
| Speak with the Dead | Arch-Lich | Mage | 1 |
| Death Knell | Arch-Lich | Mage | 1 |
| Death's Mantle | Arch-Lich | Mage | 1 |
| Minion Mastery | Arch-Lich | Mage | 1 |
| Spare Parts | Arch-Lich | Mage | 1 |
| Skeleton Army | Arch-Lich | Mage | 1 |
| Call of the Dead | Arch-Lich | Mage | 1 |
| Bestow Curse of Decay | Arch-Lich | Mage | 1 |
| Death Golem | Arch-Lich | Mage | 1 |
| Undead Resistance | Arch-Lich | Mage | 1 |
| Cursed Golem | Arch-Lich | Mage | 1 |
| Grasp of Death | Arch-Lich | Mage | 1 |
| Decaying Ray | Arch-Lich | Mage | 1 |
| Necrotic Pulse | Arch-Lich | Mage | 1 |
| Vampiric Drain | Arch-Lich | Mage | 1 |
| Desecrate | Arch-Lich | Mage | 1 |
| Killing Word | Arch-Lich | Mage | 1 |
| Elemental Protection | Elementalist | Mage | 1 |
| Ice Mastery 1 | Elementalist | Mage | 1 |
| Fire Mastery 1 | Elementalist | Mage | 1 |
| Lightning Mastery 1 | Elementalist | Mage | 1 |
| Earth Mastery 1 | Elementalist | Mage | 1 |
| Elemental Fusion | Elementalist | Mage | 1 |
| Empowered Elemental | Elementalist | Mage | 1 |
| Ice Mastery 2 | Elementalist | Mage | 1 |
| Fire Mastery 2 | Elementalist | Mage | 1 |
| Lightning Mastery 2 | Elementalist | Mage | 1 |
| Earth Mastery 2 | Elementalist | Mage | 1 |
| Greater Elemental Fusion | Elementalist | Mage | 1 |
| Ice Mastery 3 | Elementalist | Mage | 1 |
| Fire Mastery 3 | Elementalist | Mage | 1 |
| Lightning Mastery 3 | Elementalist | Mage | 1 |
| Earth Mastery 3 | Elementalist | Mage | 1 |
| Ultimate Elemental Fusion | Elementalist | Mage | 1 |
| Elemental Maelstrom | Elementalist | Mage | 1 |
| Elemental Focus | Elementalist | Mage | 1 |
| Elemental Mastery (Elementalist) | Elementalist | Mage | 1 |
| Ordainment | High Priest | Mage | 1 |
| Sermon | High Priest | Mage | 1 |
| Purge | High Priest | Mage | 1 |
| Holy Ray | High Priest | Mage | 1 |
| Holy Blast | High Priest | Mage | 1 |
| Exorcism | High Priest | Mage | 1 |
| Cure Moderate Mass | High Priest | Mage | 1 |
| Healing Word | High Priest | Mage | 1 |
| Cure Critical Mass | High Priest | Mage | 1 |
| Healing Decree | High Priest | Mage | 1 |
| Devotion 4 | High Priest | Mage | 1 |
| Mass Purify | High Priest | Mage | 1 |
| Devotion 5 | High Priest | Mage | 1 |
| Sanctify All | High Priest | Mage | 1 |
| Healing Aura | High Priest | Mage | 1 |
| Hallowed Ground | High Priest | Mage | 1 |
| Power Word Heal | High Priest | Mage | 1 |
<!-- end generated: import-skills -->

## Using an AI assistant

An AI assistant can turn a character sheet, notes or a photo of a paper sheet into a file to import. Give it the template, the JSON Schema and the skill list, then a prompt such as:

> Here is my character sheet for the AWT inventory app. Using the attached template, JSON Schema and skill list, write one JSON file in that format with my character, their class and level, and every weapon, armor, skill, familiar or ally, consumable, item and component on the sheet, with quantities. Use only skill names from the skill list. Leave out anything you aren't sure of rather than guessing, and list what you left out after the file.

Check what the assistant wrote before importing: the preview shows everything the import will do, and nothing is stored until you tap **Import**.
