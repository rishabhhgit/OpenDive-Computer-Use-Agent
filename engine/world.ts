// The few words that count at once, in other languages than Hindi and English: in their own letters, and for the languages of India also the way
// the Mac's recognizer writes them by their sound. Everything else that is said goes to the AI, which knows far more languages than this.
// Left out is what means something else in Hindi: "chalu" is enough in Telugu and "on" in Hindi, "acha" is stop in Swahili and "good" in Hindi,
// "dost" is enough in Czech and "friend" in Hindi, "seis" is stop in Finnish and "six" in Spanish.
const list = (...l: string[]) => l.join('|')

export const STOP_WORLD = list(
  'stop|halt',
  // Marathi, Gujarati, Punjabi, Nepali, Urdu
  'थांबव?ा?|पुरे|रद्द|th?a+mb?(o|un|ao|an|a|av|ava)?|rad+h?', 'રોકો|રોકાઓ|થોભો|અટકો|બંધ|બસ|ઊભા રહો|રદ|th?obho|a[td]ko|ubha ra?ho', 'ਰੁਕੋ|ਰੁਕ|ਰੋਕੋ|ਬੱਸ|ਬਸ|ਬੰਦ|ਠਹਿਰੋ|ਠਹਿਰ|theh?a?ro|thaha?ro', 'रोक्नुहोस्|रोक्नुस्|पर्खनुहोस्|पर्ख|पुग्यो|rok?nuho?s|parkh?a', 'رکو|رک|روکو|بس|بند|ٹھہرو',
  // Malayalam, Tamil, Telugu, Kannada
  'നി(ർ|ര്\u200d?)ത്ത(ൂ|ു|്|ുക|ിക്കോ)|മതി|നിൽക്കൂ|നിൽക്ക്|നിക്ക്|റദ്ദാക്കൂ|ni+r+[td]+h?(oo|u|uka|uga|o)?|ma(th|t|dh)i|nil?k+(oo|u)', 'நிறுத்து(ங்கள்|ங்க)?|நிறுத்தவும்|நில்|நில்லு(ங்க)?|போதும்|ரத்து|nir[ou]+[td]h?[td]?h?u(ng+al?)?|n[ei]l+u(nga)?|po+[tdj]h?um', 'ఆపు|ఆపండి|ఆపేయ్|ఆగు|ఆగండి|చాలు|రద్దు|a+pu|a+ ?p[ae]ndi|a+gu|a+g[ae]ndi|rad+u', 'ನಿಲ್ಲಿಸು|ನಿಲ್ಲಿಸಿ|ನಿಲ್ಲು|ನಿಲ್ಲಿ|ಸಾಕು|ರದ್ದು|nil+i ?s(i|u|ee)|sa+ku',
  // Bengali, Assamese, Odia
  'থামো|থামুন|থাম|থামাও|থামান|বন্ধ|বাতিল|দাঁড়াও|দাঁড়ান|b[ao]ndh?o|ba+til|da+n?ra+o', 'ৰখা|ৰওক|rokh?a', 'ରୁହ|ରୁହନ୍ତୁ|ଅଟକ|ବନ୍ଦ|ବାସ୍|ruha|a[td]aka',
  // Spanish, Portuguese, French, Italian, Romanian
  'para|parar|pare|det[eé]n|detente|basta|alto|cancela|cancelar|espera|espere', 'arr[eê]te|arr[eê]tez|annule|annuler|annulez|attends|attendez|ça suffit|assez', 'ferma|fermati|fermo|annulla|aspetta|smettila', 'opre[sș]te|anuleaz[aă]|a[sș]teapt[aă]',
  // German, Dutch, Swedish, Danish, Norwegian, Finnish, Estonian
  'stopp|anhalten|aufhören|hör auf|abbrechen|abbruch|warte|warten|genug|schluss', 'stoppen|wacht|annuleer|annuleren|genoeg|hou op', 'stanna|sluta|avbryt|vänta|stands|afbryd|vent|stans', 'pysähdy|lopeta|peruuta|odota|peatu|lõpeta|tühista|oota',
  // Polish, Czech, Slovak, Croatian, Hungarian, Russian, Ukrainian, Bulgarian
  'stój|zatrzymaj( się)?|przestań|anuluj|czekaj|dość', 'stůj|zastav|přestaň|zruš|počkej|stoj|prestaň|počkaj', 'stani|prestani|odustani|otkaži|čekaj|dosta', 'állj|állj meg|elég|mégse|várj', 'стоп|стой|остановись|остановитесь|останови|хватит|отмена|отмени|подожди|прекрати', 'стій|зупинись|зупини|досить|скасуй|зачекай', 'спри|чакай|стига',
  // Greek, Turkish, Arabic, Persian, Hebrew
  'σταμάτα|σταμάτησε|στοπ|ακύρωση|περίμενε|φτάνει', 'dur|durun|durdur|iptal( et)?|bekle|yeter', 'توقف|توقفي|قف|أوقف|الغاء|إلغاء|كفى|انتظر|خلاص|ta?wa[qk]+a[fp]', 'بایست|بس کن|صبر کن|لغو', 'עצור|עצרי|תעצור|בטל|חכה|מספיק',
  // Japanese, Chinese, Korean, Vietnamese, Indonesian, Malay, Thai, Filipino, Swahili
  '止まって|止めて|とめて|とまって|やめて|ストップ|待って|まって|中止|キャンセル', '停|停止|停下|停下来|停一下|取消|等一下|等等|够了|暂停|停止吧', '멈춰|멈춰요|멈춰 줘|멈춰줘|그만|그만해|그만해요|정지|중지|취소|잠깐|잠깐만|기다려|스톱', 'dừng|dừng lại|ngừng|ngừng lại|hủy|huỷ|thôi|đợi đã|khoan', 'berhenti|batal|batalkan|tunggu|hentikan|cukup', 'หยุด|หยุดก่อน|พอแล้ว|พอ|ยกเลิก|รอก่อน|เดี๋ยวก่อน', 'tigil|itigil|hinto|sandali|tama na', 'simama|subiri|ghairi',
)
/** Words around them that change nothing. */
export const BESIDE_WORLD = list('करा|कर|गर|गर्नुहोस्|आता|kara|karun?|kor[aou]|korun|kar[ao]ndi|madi|m[ae]du|chey+i?|se[iy]+|kr?upaya', 'કરો|ਕਰੋ|ਜਾਓ|ਜੀ|کرو|جاؤ|کریں|করো|করুন|কর|ਹੁਣ|କର|କରନ୍ତୁ|ചെയ്യൂ|செய்|చేయి|చేయండి|ಮಾಡು|ಮಾಡಿ', 'por favor|ahora|ya|agora|j[aá]|maintenant|tout de suite|s.il (te|vous) pla[iî]t|adesso|subito|per favore', 'bitte|jetzt|sofort|mal|nu|alsjeblieft|tack|proszę|teraz|prosím|пожалуйста|сейчас|будь ласка', 'lütfen|hemen|şimdi|من فضلك|الآن|لطفا', '今|すぐ|ください|请|快|马上|吧|지금|제발|ngay|đi|sekarang|tolong|เดี๋ยวนี้|ครับ|ค่ะ')
export const NO_WORLD = list('नको|नाही|नाय|होईना|हुँदैन|na+ko|na+hi', 'നോ|വേണ്ട|ഇല്ല|അല്ല|v[ei]n+da|வேண்டாம்|வேணாம்|இல்லை|v[ei]n[td]h?a+m|il+a+i?|వద్దు|కాదు|లేదు|va[td]+h?u|ka+dh?u|ಬೇಡ|ಇಲ್ಲ|b[ei]+da', 'না|নাহ|નહીં|નહિ|ના|નથી|ਨਹੀਂ|ਨਾ|ନା|ନାହିଁ|نہیں|مت', 'non|não|nein|nee|nej|nei|nie|нет|не надо|не|ні|ne|hayır|لا|نه|לא|όχι|ei|nem|nu', 'いいえ|いや|だめ|ダメ|やめて|不|不要|不用|不是|别|別|아니|아니요|아니오|하지 마|안 돼|không|đừng|tidak|jangan|enggak|ไม่|อย่า|hapana|hindi|huwag')
export const YES_WORLD = list('हो|होय|ठीक आहे|पाठवा?|हुन्छ|ho+y|(thik|theek) a+he', 'അതെ|ശരി|ഓക്കെ|sha?ri|ஆமாம்?|சரி|a+ma+m?|sari|అవును|సరే|a+vunu|sare|ಹೌದು|ಸರಿ|h[ao][uw]du', 'হ্যাঁ|হা|ঠিক আছে|thik a+[cs]h?ey?|હા|બરાબર|ਹਾਂ|ਠੀਕ ਹੈ|ହଁ|ہاں|جی|ٹھیک ہے', 's[ií]|vale|claro|adelante|oui|d.accord|vas-y|sim|t[aá] bom|sì|va bene|certo|da|bine', 'ja|jawohl|genau|mach das|in ordnung|natürlich|goed|doe maar|joo|kyllä|jah', 'tak|dobrze|dobra|ano|jo|áno|igen|да|хорошо|давай|конечно|так|добре', 'ναι|εντάξει|evet|tamam|olur|نعم|أجل|حسنا|تمام|بله|آره|باشه|כן|בסדר', 'はい|うん|いいよ|お願いします|是|是的|好|好的|可以|对|對|行|네|예|응|좋아|좋아요|vâng|có|được|đồng ý|ya|iya|baik|oke|ใช่|ได้|ได้เลย|ตกลง|โอเค|ndiyo|sawa|sige')
export const THANKS_WORLD = list('धन्यवाद|धन्यवादः|dh?anyava+d[aeiou]*(lu|galu)?|नandri|നന്ദി|nan+i|நன்றி|nand?ri|ధన్యవాదాలు|ಧನ್ಯವಾದಗಳು|ধন্যবাদ|dh?on+oba+d|આભાર|a+bha+r|ਧੰਨਵਾਦ|شکریہ', 'gracias|perfecto|muy bien|merci|parfait|très bien|obrigad[oa]|perfeito|grazie|perfetto|mulțumesc', 'danke|danke schön|vielen dank|perfekt|super|bedankt|dank je|tack|takk?|kiitos|aitäh', 'dziękuję|dzięki|super|děkuji|díky|ďakujem|hvala|köszönöm|спасибо|отлично|дякую|благодаря', 'ευχαριστώ|teşekkürler|teşekkür ederim|sağ ol|شكرا|شكراً|ممتاز|ممنون|مرسی|תודה', 'ありがとう|ありがとうございます|いいね|完璧|谢谢|謝謝|很好|太好了|감사합니다|고마워|고마워요|cảm ơn|cám ơn|terima kasih|makasih|bagus|ขอบคุณ|ดีมาก|salamat|asante')
