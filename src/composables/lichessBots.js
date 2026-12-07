// Opponents for Lichess "Robot Challenge (Bots)".
//
// Two kinds:
//   Lichess AI, strength 1-8   value "ai3"      POST /api/challenge/ai, always accepts, never rated
//   a BOT account              value "@maia5"   POST /api/challenge/maia5, which the bot can
//                                               decline or ignore (real-time challenges expire
//                                               after 20 seconds)
//
// Each label starts with the number the player says to pick it ("one",
// "eleven" ...); every word must be in the speech dictionaries
// (translationText.js), and the bot names aren't.
//
// The choice is kept on the device (connectionStore lichessOptions.bot) in
// both server and standalone mode.

const AI_STRENGTH_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight"]

export const BOT_CHOICES = [
  ...AI_STRENGTH_WORDS.map((word, i) => ({
    value : "ai" + (i + 1),
    label : (i + 1) + " - Lichess AI (Strength " + (i + 1) + ")",
    words : word
  })),
  // Maia: human-like engines trained on Lichess games of one rating (maiachess.com)
  { value : "@maia1", label : "11 - Maia (equal 1100 player)", words : "eleven" },
  { value : "@maia5", label : "15 - Maia (equal 1500 player)", words : "fifteen" },
  { value : "@maia9", label : "19 - Maia (equal 1900 player)", words : "nineteen" }
]

export const DEFAULT_BOT = "ai1"

export function botChoice(value) {
  return BOT_CHOICES.find((c) => c.value == value) || BOT_CHOICES[0]
}

export function isBotAccount(value) {
  return value.startsWith("@")
}

export function botAccountName(value) {
  return value.substring(1)
}

// Which of the BOT accounts are online: { maia1 : true, ... }. Empty if
// Lichess can't be reached (then nothing is marked offline).
export async function botAccountsOnline() {
  const ids = BOT_CHOICES.filter((c) => isBotAccount(c.value)).map((c) => botAccountName(c.value))
  try {
    const response = await fetch("https://lichess.org/api/users/status?ids=" + ids.join(","))
    if (!response.ok)
      return {}
    const users = await response.json()
    const online = {}
    for (const user of users)
      online[user.id] = (user.online == true)
    return online
  }
  catch (error) {
    console.log("bot status", error)
    return {}
  }
}
