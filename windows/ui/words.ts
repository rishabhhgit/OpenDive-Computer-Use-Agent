// What an answer sounds like. Apart from the voices themselves, so that it can be tested anywhere.

/** Hindi in its own script, or in Latin letters. */
const HINDI = /[\u0900-\u097F]/, MIXED = /\b(hai|hain|nahi|kar|karo|kiya|gaya|gayi|aap|aapka|mein|ka|ki|ke|ko|se|aur|yeh|woh|kya|ho|raha|rahi|diya|liya|abhi|theek)\b/gi
export const language = (text: string) => (HINDI.test(text) ? 'hi-IN' : (text.match(MIXED)?.length ?? 0) > 1 ? 'en-IN' : 'en')
/** What can be said of an answer: no code, no signs of Markdown and no long addresses. */
export const plain = (text: string) => text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/(www\.)?([^\s/]+)\S*/g, '$2').replace(/^\s*[|:\- ]+\s*$/gm, '').replace(/^\s*(#{1,6}|>|[-*+•])\s+/gm, '').replace(/[*`~]+|(?<!\w)_+|_+(?!\w)/g, '').replace(/\s*\|\s*/g, ', ').replace(/\n+/g, '. ').replace(/([.!?।:,])\s*\.\s/g, '$1 ').replace(/\s+/g, ' ').trim()
const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
/** Whether these words are only what the microphone caught of its own reading. A person who speaks into it says something else. */
export const echoes = (heard: string, reading: string) => { const w = words(heard), own = new Set(words(reading)); return w.length < 3 || w.filter(x => own.has(x)).length >= w.length / 2 }
