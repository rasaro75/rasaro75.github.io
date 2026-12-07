// Female and male device voices, by name.
//
// Browsers don't say whether a speechSynthesis voice is female or male, only
// its name and language, so the names are matched against these lists. A
// voice counts as female or male if any word of its name is in the list
// ("Microsoft Zira Desktop" -> zira, "Google UK English Female" -> female).
// Accents and capitals are ignored. To add a voice, add its name, in lower
// case, to the right list; a voice in neither list is simply left unclassified.
// A voice whose name has no telling word goes in WHOLE_NAMES, by its full name.

const WHOLE_NAMES = {
  "google us english" : "f"          // Chrome's US voice
}

const FEMALE_NAMES = [
  // words some browsers put in the name
  "female", "woman", "femme", "frau", "donna", "mujer", "mulher",
  // Apple, English
  "samantha", "karen", "moira", "tessa", "fiona", "victoria", "allison", "ava", "susan",
  "serena", "kate", "veena", "nicky", "zoe", "kathy", "martha", "catherine", "isha", "agnes",
  // Microsoft, English
  "zira", "aria", "jenny", "hazel", "linda", "heera", "libby", "sonia", "natasha",
  "michelle", "emma", "ana", "clara", "neerja",
  // Spanish
  "monica", "paulina", "marisol", "soledad", "angelica", "helena", "laura", "sabina",
  "elvira", "dalia", "paloma", "elena", "lupe", "esperanza",
  // French
  "amelie", "audrey", "aurelie", "marie", "julie", "hortense", "denise", "sylvie", "chantal",
  // German
  "anna", "petra", "katja", "hedda", "marlene", "vicki", "amala", "louisa",
  // Italian
  "alice", "federica", "paola", "elsa", "isabella",
  // Portuguese
  "joana", "luciana", "catarina", "fernanda", "francisca", "maria", "raquel", "ines"
]

const MALE_NAMES = [
  "male", "man", "homme", "mann", "uomo", "hombre", "homem",
  // Apple, English
  "alex", "daniel", "fred", "tom", "oliver", "arthur", "aaron", "evan", "gordon", "lee",
  "ralph", "albert", "bruce", "junior", "nathan", "rishi", "reed", "rocko",
  // Microsoft, English
  "david", "mark", "guy", "george", "james", "ryan", "christopher", "eric", "roger",
  "steffan", "william", "liam", "brian", "prabhat",
  // Spanish
  "jorge", "juan", "diego", "carlos", "pablo", "raul", "alvaro", "alonso",
  // French
  "thomas", "nicolas", "paul", "henri", "claude",
  // German
  "markus", "yannick", "stefan", "conrad", "killian",
  // Italian
  "luca", "cosimo", "giorgio",
  // Portuguese
  "felipe", "helio", "duarte", "antonio"
]

const femaleSet = new Set(FEMALE_NAMES)
const maleSet = new Set(MALE_NAMES)

function nameWords(name) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
             .split(/[^a-z]+/).filter((w) => w != "")
}

// "f", "m", or "" when the name isn't in either list.
export function guessVoiceGender(voiceName) {
  const words = nameWords(voiceName || "")
  const whole = WHOLE_NAMES[words.join(" ")]
  if (whole)
    return whole
  if (words.some((w) => femaleSet.has(w)))
    return "f"
  if (words.some((w) => maleSet.has(w)))
    return "m"
  return ""
}
