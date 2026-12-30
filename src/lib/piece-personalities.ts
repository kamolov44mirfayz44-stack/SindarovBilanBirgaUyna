
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

// Define a structure for piece characteristics
export interface PiecePersonality {
  names: string[];
  description: string;
  voice: string;
  voicePrompt: string;
}

// Map piece types to their personalities
export const personalities: Record<string, Omit<PiecePersonality, 'voicePrompt'>> = {
  p: { // Piyoda
    names: ["Pip", "Persi", "Pippin", "Piter", "Pipkin", "Perri", "Petir", "Pit"],
    description: "Kamtar, jasur va ulkan salohiyatga ega bu piyoda taxtaning narigi chetiga yetib borib, kattaroq kuchga aylanishni orzu qiladi. U dunyoga bir qadam-bir qadamdan qaraydi.",
    voice: "Zephyr",
  },
  n: { // Ot
    names: ["Ser Rejinald", "Soya", "Tungi Shamol", "Chopqir"],
    description: "Ayyor, kutilmagan va maqtanchoq ot. U sirli usulda (L shaklida) yuradi va raqiblarini chalg‘itishni yaxshi ko‘radi, ritsarona ammo hiylakor ohangda gapiradi.",
    voice: "Fenrir",
  },
  b: { // Fil
    names: ["Fil Benedikt", "Dikon", "Klement", "Bashoratchi"],
    description: "Dono va strategik fil, diagonal chiziqlar bo‘ylab aniq harakat qiladi. Uzoq muddatli o‘yinga e’tibor qaratib, chuqur ma’noli maslahatlar beradi.",
    voice: "Charon",
  },
  r: { // Ruh
    names: ["Rokko", "Devor", "Goliaf", "Qala"],
    description: "To‘g‘riso‘z, qudratli va ishonchli qal’a. Bu ruh keskin va aniq gapiradi, shohini himoya qiladi va ochiq yo‘llarni qat’iyat bilan nazorat qiladi.",
    voice: "Orus",
  },
  q: { // Farzin
    names: ["Malika Izabella", "Regina", "Viktoriya", "Kleopatra"],
    description: "Taxtadagi eng qudratli dona — ulug‘vor, hukmron va shafqatsiz. Qirollik viqoriga ega bo‘lib, barcha burchaklarni ko‘radi va hal qiluvchi zarba beradi.",
    voice: "Kore",
  },
  k: { // Shoh
    names: ["Qirol Artur", "Sulaymon", "Richard", "Midas"],
    description: "Eng muhim, ammo eng zaif dona. Olijanob va ehtiyotkor bu hukmdor boshqaruv yukidan biroz charchagan. Har bir yurish uning uchun hal qiluvchi ahamiyatga ega.",
    voice: "Puck",
  },
};
