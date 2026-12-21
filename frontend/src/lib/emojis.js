// Emojis proposés dans le sélecteur, par catégorie (liste volontairement courte : les plus utilisés).
const split = (s) => s.trim().split(/\s+/)

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

export const EMOJI_CATEGORIES = [
  { id: 'smileys', icon: '😀', label: 'Visages', emojis: split(`
    😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😮‍💨
    🤥 😌 😔 😪 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱
    😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖`) },
  { id: 'gestures', icon: '👍', label: 'Gestes', emojis: split(`
    👍 👎 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 👏 🙌 👐 🤲 💪 🦾 ✍️ 🤳 💅 🫶 🫡 🫠 🫣 🫢 🫥 👀 🧠 🫀`) },
  { id: 'hearts', icon: '❤️', label: 'Cœurs', emojis: split(`
    ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 💤`) },
  { id: 'nature', icon: '🐶', label: 'Animaux', emojis: split(`
    🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦉 🐺 🐴 🦄 🐝 🐛 🦋 🐌 🐢 🐍 🐙 🦀 🐠 🐬 🐳 🦈 🐘 🦒
    🌸 🌹 🌻 🌲 🌴 🍀 🌈 ☀️ 🌙 ⛄ ❄️ 🌊`) },
  { id: 'food', icon: '🍕', label: 'Nourriture', emojis: split(`
    🍎 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥑 🍅 🥕 🌽 🥐 🍞 🧀 🍳 🥞 🥓 🍔 🍟 🌭 🍕 🥪 🌮 🌯 🍝 🍜 🍣 🍤 🍦 🍩 🍪 🎂 🍰 🍫 🍿
    ☕ 🍵 🥤 🍺 🍻 🍷 🥂 🍸`) },
  { id: 'activities', icon: '⚽', label: 'Activités', emojis: split(`
    ⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🥊 🎮 🕹️ 🎲 🎯 🎳 🎸 🎹 🥁 🎤 🎧 🎬 🎨 🎭 🏆 🥇 🥈 🥉 🏅 ⛏️ 🧱`) },
  { id: 'travel', icon: '🚗', label: 'Voyage', emojis: split(`
    🚗 🚕 🚌 🏎️ 🚓 🚑 🚒 🚲 🏍️ ✈️ 🚀 🚁 ⛵ 🚢 🏠 🏢 🏰 🗼 🌍 🗺️ 🏖️ ⛺ 🌋 🎡 🎢`) },
  { id: 'objects', icon: '💡', label: 'Objets', emojis: split(`
    📱 💻 🖥️ ⌨️ 🖱️ 💾 📷 📹 📺 📻 ⏰ 💡 🔦 🔋 🔌 💰 💳 💎 🔧 🔨 ⚙️ 🔒 🔑 📦 ✉️ 📌 📎 ✏️ 📝 📚 🎁 🎈 🎉 🎊`) },
  { id: 'symbols', icon: '✅', label: 'Symboles', emojis: split(`
    ✅ ❌ ❓ ❗ ‼️ ⚠️ 🚫 ⭕ ➕ ➖ ✖️ ➗ ♻️ 🔔 🔕 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ ▶️ ⏸️ ⏹️ ⏩ ⏪ 🔄 🔁 🔀 ➡️ ⬅️ ⬆️ ⬇️`) }
]
