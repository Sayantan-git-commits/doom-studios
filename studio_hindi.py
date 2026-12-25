"""Hindi and Hinglish text made ready for a voice.

    say(text)        what a person would read aloud, in Devanagari: numbers, money, dates, short forms, romanised Hindi
    phonemes(text)   the same as sounds, for Kokoro's Hindi voices

Written for this Studio; no outside data.
"""
from __future__ import annotations

import re
import unicodedata
from functools import lru_cache

# ---------------------------------------------------------------- numbers
TO99 = ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस '
        'तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास '
        'पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर '
        'चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे '
        'पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split()
MONTHS = 'जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर'.split()
ORDINAL = {1: 'पहला', 2: 'दूसरा', 3: 'तीसरा', 4: 'चौथा', 6: 'छठा'}
UNITS = {'km': 'किलोमीटर', 'kg': 'किलो', 'gm': 'ग्राम', 'cm': 'सेंटीमीटर', 'mm': 'मिलीमीटर', 'mb': 'एम बी', 'gb': 'जी बी', 'tb': 'टी बी', 'hrs': 'घंटे', 'hr': 'घंटा', 'min': 'मिनट',
         'sec': 'सेकंड', 'ml': 'मिलीलीटर', 'x': 'गुना', 'k': 'हज़ार', 'cr': 'करोड़', 'crore': 'करोड़', 'crores': 'करोड़', 'lakh': 'लाख', 'lakhs': 'लाख', 'am': 'ए एम', 'pm': 'पी एम'}
LETTERS = dict(zip('abcdefghijklmnopqrstuvwxyz', 'ए बी सी डी ई एफ़ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड'.split()))


def number(n: int) -> str:
    if n < 100:
        return TO99[n]
    for size, name in ((10 ** 9, 'अरब'), (10 ** 7, 'करोड़'), (10 ** 5, 'लाख'), (1000, 'हज़ार'), (100, 'सौ')):
        if n >= size:
            head, rest = divmod(n, size)
            return f'{number(head)} {name}' + (f' {number(rest)}' if rest else '')
    return ''


def _digits(s: str) -> str:
    return ' '.join(TO99[int(c)] for c in s)


def _amount(s: str) -> str:
    """'1,25,000' or '12.5' in words; a code or telephone number digit by digit."""
    whole, _, part = s.replace(',', '').partition('.')
    if len(whole) > 11 or (len(whole) > 1 and whole[0] == '0') or (len(whole) >= 9 and ',' not in s and not part):
        return _digits(whole)
    return number(int(whole or 0)) + (f' दशमलव {_digits(part)}' if part else '')


def _year(y: int) -> str:
    if not 1100 <= y < 2000:
        return number(y)
    return f'{TO99[y // 100]} सौ' + (f' {TO99[y % 100]}' if y % 100 else '')


def _numbers(t: str) -> str:
    n = r'\d[\d,]*(?:\.\d+)?'
    unit = '|'.join(sorted(UNITS, key=len, reverse=True))
    big = r'(?:\s*(करोड़|लाख|हज़ार|हजार|crores?|lakhs?|cr|k)(?![\wऀ-ॿ]))?'

    def said(u: str | None) -> str:
        return f' {UNITS.get(u.lower(), u)}' if u else ''

    t = re.sub(r'\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b', lambda m: f'{number(int(m[1]))} {MONTHS[int(m[2]) - 1]} {_year(int(m[3]))}' if 1 <= int(m[2]) <= 12 else m[0], t)
    t = re.sub(r'\b(\d{1,2}):(\d{2})\b(\s*बजे)?(?:\s*(?:am|pm)\b)?', lambda m: number(int(m[1])) + (' बजकर ' + number(int(m[2])) + ' मिनट' if int(m[2]) else ' बजे'), t, flags=re.I)
    t = re.sub(rf'(?:₹|\bRs\.?|\bINR)\s*({n}){big}', lambda m: _amount(m[1]) + said(m[2]) + ' रुपये', t, flags=re.I)
    t = re.sub(rf'\$\s*({n}){big}', lambda m: _amount(m[1]) + said(m[2]) + ' डॉलर', t, flags=re.I)
    t = re.sub(r'रुपये\s+(?:रुपये|रुपए|रुपया|rupaye|rupees)(?![\wऀ-ॿ])', 'रुपये', t, flags=re.I)
    t = re.sub(rf'({n})\s*%', lambda m: _amount(m[1]) + ' प्रतिशत', t)
    t = re.sub(r'\b(\d{1,2})(?:st|nd|rd|th|वाँ|वां)(?![\wऀ-ॿ])', lambda m: ORDINAL.get(int(m[1]), number(int(m[1])) + 'वाँ'), t)
    month = '|'.join(MONTHS + ['फरवरी', 'सितम्बर', 'नवम्बर', 'दिसम्बर'])
    t = re.sub(rf'((?:{month}),?\s+)(\d{{4}})\b', lambda m: m[1] + _year(int(m[2])), t)
    t = re.sub(r'\b(1[1-9]\d\d)\b(?=\s*(?:में|के|से|की|का|तक))', lambda m: _year(int(m[1])), t)
    t = re.sub(r'\b(OTP|PIN|code|कोड|ओटीपी)\s+(\d{3,8})\b', lambda m: f'{m[1]} {_digits(m[2])}', t, flags=re.I)
    t = re.sub(rf'({n})\s*[-–]\s*({n})', lambda m: f'{_amount(m[1])} से {_amount(m[2])}', t)
    t = re.sub(rf'({n})\s*({unit})\b', lambda m: _amount(m[1]) + said(m[2]), t, flags=re.I)
    return re.sub(n, lambda m: ' ' + _amount(m[0].rstrip(',')) + (', ' if m[0].endswith(',') else ' '), t)


# ---------------------------------------------------------------- words
# Dots that are usually left out when typing, and forms that are spoken differently from how they are written
DOTS = dict(p.split('=') for p in (
    'ज्यादा=ज़्यादा जरूर=ज़रूर जरूरी=ज़रूरी जरूरत=ज़रूरत बाजार=बाज़ार हजार=हज़ार हजारों=हज़ारों रोज=रोज़ रोजाना=रोज़ाना चीज=चीज़ चीजें=चीज़ें चीजों=चीज़ों आवाज=आवाज़ आवाजें=आवाज़ें जिंदगी=ज़िंदगी '
    'जिन्दगी=ज़िंदगी नजर=नज़र नजदीक=नज़दीक मेज=मेज़ तेज=तेज़ तेजी=तेज़ी सब्जी=सब्ज़ी दरवाजा=दरवाज़ा अंदाज=अंदाज़ अंदाजा=अंदाज़ा इजाजत=इजाज़त इज्जत=इज़्ज़त कर्ज=क़र्ज़ जमीन=ज़मीन जमाना=ज़माना कागज=काग़ज़ '
    'मजा=मज़ा मजेदार=मज़ेदार फोन=फ़ोन फिल्म=फ़िल्म फिल्में=फ़िल्में सिर्फ=सिर्फ़ साफ=साफ़ तरफ=तरफ़ फायदा=फ़ायदा फायदे=फ़ायदे फैसला=फ़ैसला फैसले=फ़ैसले फर्क=फ़र्क़ सफर=सफ़र खिलाफ=ख़िलाफ़ '
    'काफी=काफ़ी माफ=माफ़ माफी=माफ़ी फॉर्म=फ़ॉर्म ऑफिस=ऑफ़िस फ्री=फ़्री फेसबुक=फ़ेसबुक फाइल=फ़ाइल फीचर=फ़ीचर फीचर्स=फ़ीचर्स फोटो=फ़ोटो प्रोफाइल=प्रोफ़ाइल पोर्टफोलियो=पोर्टफ़ोलियो ग्राफ=ग्राफ़ '
    'मुनाफा=मुनाफ़ा नुकसान=नुक़सान शुरूआत=शुरुआत खुद=ख़ुद खबर=ख़बर खरीद=ख़रीद खरीदना=ख़रीदना खास=ख़ास खत्म=ख़त्म खराब=ख़राब खुश=ख़ुश वक्त=वक़्त कीमत=क़ीमत तरीका=तरीक़ा तरीके=तरीक़े गलत=ग़लत गलती=ग़लती गलतियां=ग़लतियाँ '
    'यह=ये वह=वो छः=छह बढिया=बढ़िया पढना=पढ़ना लडका=लड़का लडकी=लड़की बडा=बड़ा बडी=बड़ी बडे=बड़े थोडा=थोड़ा थोडी=थोड़ी जोडना=जोड़ना').split())
SHORT = {'डॉ.': 'डॉक्टर', 'रु.': 'रुपये', 'रू.': 'रुपये', '&': ' और ', '+': ' प्लस ', '=': ' बराबर ', '@': ' ऐट ', '/': ' ', '%': ' प्रतिशत'}
# Romanised Hindi as people type it. * marks words that are English words too: they count as Hindi only in a Hindi sentence.
_ROMAN = dict(p.split('=') for p in (
    'aaj=आज aap=आप aapka=आपका aapke=आपके aapki=आपकी aapko=आपको aapne=आपने aapse=आपसे apna=अपना apne=अपने apni=अपनी aur=और ab*=अब abhi=अभी agar=अगर aisa=ऐसा aise=ऐसे aisi=ऐसी aata=आता aati=आती aate=आते aana=आना aaya=आया aaye=आए '
    'aayi=आई aage=आगे accha=अच्छा acha=अच्छा achha=अच्छा achhe=अच्छे acche=अच्छे achchi=अच्छी acchi=अच्छी asaan=आसान aasan=आसान aasaan=आसान asli=असली baad=बाद baat=बात baatein=बातें bahut=बहुत bohot=बहुत bahot=बहुत bina=बिना bilkul=बिल्कुल '
    'bada=बड़ा bade=बड़े badi=बड़ी badhao=बढ़ाओ badhta=बढ़ता badhiya=बढ़िया badalna=बदलना banao=बनाओ banaya=बनाया banaye=बनाएँ banate=बनाते banana*=बनाना banta=बनता bante=बनते bas*=बस batao=बताओ bataye=बताए batana=बताना bech=बेच becho=बेचो bhi=भी '
    'bhai=भाई bhaiya=भैया bhul=भूल bolo=बोलो bola=बोला bolna=बोलना chahiye=चाहिए chalo=चलो chalta=चलता chalte=चलते chala=चला chalao=चलाओ chhota=छोटा chota=छोटा chhote=छोटे chhoti=छोटी cheez=चीज़ cheezein=चीज़ें daam=दाम dekho=देखो dekhiye=देखिए dekhna=देखना '
    'dekha=देखा dekhte=देखते dekhein=देखें dekhenge=देखेंगे dete=देते deta=देता deti=देती dena=देना diya=दिया diye=दिए dikhao=दिखाओ dikhta=दिखता dikhe=दिखे din*=दिन dil=दिल do*=दो dono=दोनों dost=दोस्त dosto=दोस्तो dusra=दूसरा doosra=दूसरा duniya=दुनिया ek=एक '
    'fayda=फ़ायदा faayda=फ़ायदा fir*=फिर phir=फिर fark=फ़र्क़ galat=ग़लत galti=ग़लती galtiyan=ग़लतियाँ ghar=घर gaya=गया gaye=गए gayi=गई ghanta=घंटा hai=है hain=हैं haan=हाँ ha*=हाँ hi*=ही ho*=हो hoga=होगा hogi=होगी honge=होंगे hona=होना hota=होता hote=होते hoti=होती '
    'hua=हुआ hue*=हुए hui=हुई hum*=हम humara=हमारा hamara=हमारा hamare=हमारे humare=हमारे hamari=हमारी humari=हमारी humko=हमको hume=हमें humein=हमें hamein=हमें hisaab=हिसाब hisab=हिसाब har=हर hafta=हफ़्ता hafte=हफ़्ते itna=इतना itne=इतने itni=इतनी is*=इस isme=इसमें '
    'ismein=इसमें iska=इसका iske=इसके iski=इसकी isko=इसको ise=इसे isliye=इसलिए idhar=इधर jab*=जब jaisa=जैसा jaise=जैसे jaisi=जैसी jaldi=जल्दी jagah=जगह jahan=जहाँ jaha=जहाँ jaan=जान jana=जाना jaana=जाना jata=जाता jaata=जाता jate=जाते jaate=जाते jati=जाती jaati=जाती jaye=जाए jaaye=जाए '
    'jao=जाओ jeet=जीत jitna=जितना jitne=जितने jo*=जो jiska=जिसका jisme=जिसमें jodo=जोड़ो kaam=काम kab=कब kabhi=कभी kaha=कहा kahan=कहाँ kahani=कहानी kaho=कहो kahin=कहीं kaise=कैसे kaisa=कैसा kaisi=कैसी kal=कल kam=कम kamai=कमाई kamao=कमाओ kar=कर karo=करो kare=करे karein=करें '
    'karen*=करें karenge=करेंगे karega=करेगा karegi=करेगी karna=करना karne=करने karni=करनी karta=करता karte=करते karti=करती karke=करके karunga=करूँगा karungi=करूँगी kaun=कौन ke=के ki=की ka=का ko=को kharcha=ख़र्चा khareedo=ख़रीदो kharido=ख़रीदो khatam=ख़त्म khud=ख़ुद khush=ख़ुश '
    'kitna=कितना kitne=कितने kitni=कितनी kisi=किसी kisko=किसको kiya=किया kiye=किए koi=कोई kuch=कुछ kuchh=कुछ kya=क्या kyu=क्यों kyun=क्यों kyon=क्यों kyunki=क्योंकि lagta=लगता lagti=लगती lagao=लगाओ lekin=लेकिन lena=लेना lete=लेते leta=लेता lo*=लो log*=लोग logon=लोगों liya=लिया '
    'liye=लिए likho=लिखो likhna=लिखना likhte=लिखते main*=मैं mai=मैं maine*=मैंने maza=मज़ा mat*=मत matlab=मतलब mehnat=मेहनत me*=में mein=में mera=मेरा mere*=मेरे meri=मेरी mujhe=मुझे mujhse=मुझसे mila=मिला milega=मिलेगा milta=मिलता milte=मिलते milo=मिलो mushkil=मुश्किल na=ना naam=नाम nahi=नहीं '
    'nahin=नहीं nahii=नहीं naya=नया naye=नए nayi=नई ne=ने neeche=नीचे nikalo=निकालो nuksan=नुक़सान nuksaan=नुक़सान paas=पास pehla=पहला pehle=पहले pahle=पहले pehli=पहली paisa=पैसा paise=पैसे paison=पैसों pata=पता par*=पर pe=पे poora=पूरा pura=पूरा poori=पूरी pure*=पूरे raha=रहा rahe=रहे rahi=रही raho=रहो '
    'rakho=रखो rakhna=रखना raat=रात roz=रोज़ rozana=रोज़ाना rupaye=रुपये rupay=रुपये sab=सब sabse=सबसे sabhi=सभी sahi=सही saal=साल saath=साथ sath=साथ saare=सारे sare=सारे saari=सारी samajh=समझ samajhna=समझना samajho=समझो samay=समय se=से seedha=सीधा seekho=सीखो sikho=सीखो seekhna=सीखना seekhte=सीखते '
    'shuru=शुरू shuruaat=शुरुआत sirf=सिर्फ़ so*=सो socho=सोचो socha=सोचा soch=सोच subah=सुबह suno=सुनो sunna=सुनना shaam=शाम shayad=शायद taki=ताकि taaki=ताकि tab*=तब tak=तक tarah=तरह tarika=तरीक़ा tareeka=तरीक़ा tera=तेरा tere=तेरे teri=तेरी teen*=तीन to*=तो toh=तो tum=तुम tumhara=तुम्हारा tumhare=तुम्हारे '
    'tumko=तुमको tumhe=तुम्हें tha=था the*=थे thi=थी thoda=थोड़ा thodi=थोड़ी us*=उस uska=उसका uske=उसके uski=उसकी usko=उसको use*=उसे usme=उसमें unka=उनका unke=उनके unko=उनको wahan=वहाँ waha=वहाँ wahi=वही wala=वाला wale=वाले wali=वाली waqt=वक़्त woh=वो wo=वो yaad=याद yaar=यार yahan=यहाँ yaha=यहाँ yahi=यही '
    'ye=ये yeh=ये zaroor=ज़रूर zaroori=ज़रूरी zarurat=ज़रूरत zaroorat=ज़रूरत zindagi=ज़िंदगी zyada=ज़्यादा jyada=ज़्यादा jada=ज़्यादा namaste=नमस्ते namaskar=नमस्कार dhanyavaad=धन्यवाद dhanyawad=धन्यवाद shukriya=शुक्रिया bharat=भारत hindi=हिंदी nivesh=निवेश bazaar=बाज़ार bazar=बाज़ार '
    'pasand=पसंद hoon=हूँ hun=हूँ hu=हूँ swagat=स्वागत behtar=बेहतर seekh=सीख sikh=सीख samjha=समझा samjhe=समझे samjhi=समझी khabar=ख़बर khabrein=ख़बरें khaas=ख़ास kharab=ख़राब kimat=क़ीमत keemat=क़ीमत dhyan=ध्यान dhyaan=ध्यान duur=दूर door*=दूर asar=असर aasman=आसमान aankh=आँख aankhen=आँखें '
    'awaaz=आवाज़ awaz=आवाज़ aadat=आदत aadatein=आदतें aadmi=आदमी aurat=औरत bachcha=बच्चा baccha=बच्चा bacche=बच्चे bachat=बचत barabar=बराबर beech=बीच bharosa=भरोसा bhavishya=भविष्य chhod=छोड़ chhodo=छोड़ो dar=डर dhanda=धंधा dheere=धीरे dikh=दिख dimag=दिमाग़ dimaag=दिमाग़ faisla=फ़ैसला faisle=फ़ैसले '
    'gussa=ग़ुस्सा hamesha=हमेशा himmat=हिम्मत intezaar=इंतज़ार intezar=इंतज़ार insaan=इंसान izzat=इज़्ज़त jeevan=जीवन jeena=जीना jeeto=जीतो jodna=जोड़ना joda=जोड़ा josh*=जोश jhooth=झूठ kaafi=काफ़ी kafi=काफ़ी kagaz=काग़ज़ khel=खेल khush=ख़ुश khushi=ख़ुशी khulna=खुलना kholo=खोलो koshish=कोशिश lagega=लगेगा lakshya=लक्ष्य '
    'lamba=लंबा likha=लिखा maa=माँ madad=मदद manzil=मंज़िल maut=मौत mausam=मौसम mehenga=महँगा mahina=महीना mahine=महीने mil=मिल milkar=मिलकर mitti=मिट्टी mohabbat=मोहब्बत mooh=मुँह nazar=नज़र nuksaan=नुक़सान paani=पानी padhna=पढ़ना padho=पढ़ो padhai=पढ़ाई parivaar=परिवार parivar=परिवार pyaar=प्यार pyar=प्यार '
    'raasta=रास्ता rasta=रास्ता raaste=रास्ते ruko=रुको sapna=सपना sapne=सपने sach=सच sachcha=सच्चा sawaal=सवाल sawal=सवाल jawab=जवाब jawaab=जवाब safar=सफ़र safalta=सफलता saaf=साफ़ sambhal=सँभाल shaandar=शानदार shandar=शानदार sheher=शहर shehar=शहर suraksha=सुरक्षा suvidha=सुविधा taiyar=तैयार taiyaar=तैयार '
    'tarakki=तरक़्क़ी tareeke=तरीक़े tez=तेज़ teji=तेज़ी tezi=तेज़ी umeed=उम्मीद ummeed=उम्मीद uth=उठ utho=उठो vyapar=व्यापार vyapaar=व्यापार vishwas=विश्वास vishwaas=विश्वास yojana=योजना zameen=ज़मीन zor=ज़ोर agla=अगला agle=अगले agli=अगली pichla=पिछला pichle=पिछले pichli=पिछली ek=एक chaar=चार paanch=पाँच saat=सात aath=आठ nau=नौ '
    'das=दस bees=बीस pachaas=पचास sau=सौ hazaar=हज़ार hazar=हज़ार lakh=लाख crore=करोड़ karod=करोड़ rakhiye=रखिए kijiye=कीजिए lijiye=लीजिए dijiye=दीजिए jaiye=जाइए aaiye=आइए kariye=करिए sochiye=सोचिए samajhiye=समझिए boliye=बोलिए suniye=सुनिए rahiye=रहिए padhiye=पढ़िए chaliye=चलिए').split())
ROMAN, MAYBE = {k.rstrip('*'): v for k, v in _ROMAN.items()}, {k[:-1] for k in _ROMAN if k.endswith('*')}
ENGLISH = set('a an the of with and for your you this that from are was were will can has have not but or by at be it its our we they he she my if then than as on when what how why which who all any more most new get make free now best'.split())
# English words as people in India say them
LOAN = dict(p.split('=') for p in (
    'portfolio=पोर्टफ़ोलियो portfolios=पोर्टफ़ोलियोज़ trade=ट्रेड trades=ट्रेड्स trading=ट्रेडिंग trader=ट्रेडर traders=ट्रेडर्स market=मार्केट markets=मार्केट्स data=डेटा app=ऐप apps=ऐप्स check=चेक chart=चार्ट charts=चार्ट्स journal=जर्नल profit=प्रॉफ़िट loss=लॉस video=वीडियो videos=वीडियोज़ '
    'studio=स्टूडियो design=डिज़ाइन post=पोस्ट posts=पोस्ट्स reel=रील reels=रील्स account=अकाउंट invest=इन्वेस्ट investment=इन्वेस्टमेंट investor=इन्वेस्टर investors=इन्वेस्टर्स stock=स्टॉक stocks=स्टॉक्स share=शेयर shares=शेयर्स fund=फ़ंड funds=फ़ंड्स mutual=म्यूचुअल broker=ब्रोकर brokers=ब्रोकर्स '
    'online=ऑनलाइन offline=ऑफ़लाइन download=डाउनलोड link=लिंक click=क्लिक free=फ़्री new=न्यू use=यूज़ user=यूज़र users=यूज़र्स team=टीम company=कंपनी business=बिज़नेस customer=कस्टमर customers=कस्टमर्स brand=ब्रैंड marketing=मार्केटिंग content=कॉन्टेंट social=सोशल media=मीडिया instagram=इंस्टाग्राम '
    'facebook=फ़ेसबुक youtube=यूट्यूब whatsapp=वॉट्सऐप google=गूगल phone=फ़ोन mobile=मोबाइल website=वेबसाइट computer=कंप्यूटर software=सॉफ़्टवेयर feature=फ़ीचर features=फ़ीचर्स time=टाइम date=डेट report=रिपोर्ट reports=रिपोर्ट्स risk=रिस्क strategy=स्ट्रैटजी plan=प्लान price=प्राइस order=ऑर्डर orders=ऑर्डर्स '
    'buy=बाय sell=सेल start=स्टार्ट stop=स्टॉप today=टुडे live=लाइव screen=स्क्रीन button=बटन login=लॉगिन email=ईमेल message=मैसेज notification=नोटिफ़िकेशन notifications=नोटिफ़िकेशन्स calendar=कैलेंडर dashboard=डैशबोर्ड basket=बास्केट baskets=बास्केट्स paper=पेपर sector=सेक्टर sectors=सेक्टर्स '
    'nifty=निफ़्टी sensex=सेंसेक्स bank=बैंक platform=प्लेटफ़ॉर्म play=प्ले store=स्टोर ok=ओके okay=ओके please=प्लीज़ sorry=सॉरी thanks=थैंक्स follow=फ़ॉलो subscribe=सब्सक्राइब comment=कमेंट save=सेव simple=सिंपल easy=ईज़ी smart=स्मार्ट track=ट्रैक mistake=मिस्टेक mistakes=मिस्टेक्स emotion=इमोशन '
    'emotions=इमोशन्स entry=एंट्री exit=एग्ज़िट target=टारगेट win=विन winning=विनिंग rate=रेट month=मंथ week=वीक year=ईयर daily=डेली best=बेस्ट ready=रेडी template=टेम्पलेट templates=टेम्पलेट्स music=म्यूज़िक voice=वॉइस edit=एडिट export=एक्सपोर्ट upload=अपलोड payment=पेमेंट successful=सक्सेसफ़ुल '
    'doom=ऐसरैक्स').split())
SPELL_AS_WORD = {'nifty', 'doom'}


def _roman(word: str) -> str:
    """Unknown romanised Hindi, letter by letter: 'samjhenge' → समझेंगे."""
    s, out, i, opened = re.sub(r'(?<=[^a])akar$', 'aakar', word.lower()), '', 0, False  # ghabrakar, dikhakar
    cons = {'chh': 'छ', 'kh': 'ख', 'gh': 'घ', 'ch': 'च', 'jh': 'झ', 'th': 'थ', 'dh': 'ध', 'ph': 'फ', 'bh': 'भ', 'sh': 'श', 'k': 'क', 'g': 'ग', 'c': 'क', 'j': 'ज', 't': 'त', 'd': 'द', 'n': 'न', 'p': 'प', 'f': 'फ़', 'b': 'ब', 'm': 'म',
            'y': 'य', 'r': 'र', 'l': 'ल', 'v': 'व', 'w': 'व', 's': 'स', 'h': 'ह', 'z': 'ज़', 'q': 'क़', 'x': 'क्स'}
    vowels = {'aa': ('आ', 'ा'), 'ai': ('ऐ', 'ै'), 'au': ('औ', 'ौ'), 'ee': ('ई', 'ी'), 'ii': ('ई', 'ी'), 'oo': ('ऊ', 'ू'), 'uu': ('ऊ', 'ू'), 'a': ('अ', ''), 'i': ('इ', 'ि'), 'u': ('उ', 'ु'), 'e': ('ए', 'े'), 'o': ('ओ', 'ो')}
    while i < len(s):
        v = next((k for k in sorted(vowels, key=len, reverse=True) if s.startswith(k, i)), None)
        if v:
            i += len(v)
            full, sign = vowels[v]
            if i == len(s) and v in ('a', 'i', 'u'):
                full, sign = {'a': ('आ', 'ा'), 'i': ('ई', 'ी'), 'u': ('ऊ', 'ू')}[v]
            out += sign if opened else full
            opened = False
            continue
        if s[i] == 'n' and i + 1 < len(s) and s[i + 1] in 'gkdtbpcj' and out and not opened:
            out, i = out + 'ं', i + 1
            continue
        c = next((k for k in cons if s.startswith(k, i)), None)
        if not c:
            i += 1
            continue
        # two consonants in a row join when they are the same or the second one glides; otherwise the short a between them is silent anyway
        if opened and (out.endswith(cons[c]) or c in ('y', 'v', 'w')):
            out += '्'
        out, i, opened = out + cons[c], i + len(c), True
    return out


# Common English words that a Hindi sentence may hold: the pattern below learns from them what an English word looks like
_EN = set('''about account after agent all also always amount and any apply area around back balance base because before better big board book brand break bring build business call camera can card care case cash chance change channel charge choice choose city class clean clear close code
    kitchen collect color come common community complete connect control cost could country create credit culture customer daily dark data day deal decision deep design detail digital direct discount discover does done down dream drive each early earn easy education effort email end energy enjoy enough every example
    exchange expert explain express face fact family fast feature feel field file final finance find first fix focus food form free friend full fund future game general get gift give goal going gold good great group grow growth guide habit hand happy hard have health help here high history home hope hour house
    idea image important income increase industry information interest interface invite issue job join journey keep kind know language large last late launch lead learn leave less lesson level life light like limit line list little local long look love low machine main manage map mark match matter meeting member mind
    minute model moment money monthly more morning most move movie much name nature need network never news next night nothing number offer office often once only open option other over own pack page part partner party pattern pay people perfect person photo picture place plan play point popular power practice
    premium present problem process product profile program progress project protect public purchase quality question quick quiz range reach read real reason record reduce refer register regular relax remember repeat request research result return review reward right ring room rule run safe sale same sample scene
    school score search second secret section secure security see select send series serious service session set setup shape short should show side sign signal single size skill sleep small social solution some sound source space special speed spend sport staff stage standard state status stay step still story
    street strong student study style success support sure system table take talk tax teach team technology test text theme thing think through ticket tip title together tomorrow tool top topic total touch trend trust truth try type under understand update upgrade value version very view visit visual
    wait wallet want warning watch water way weekly welcome well white why wide window wish without woman wonder word work world worry would write wrong yesterday young zero breakout candle volume intraday option futures index equity dividend stoploss swing scalping demat'''.split())


@lru_cache(1)
def _shapes() -> tuple[dict[str, float], float]:
    """How Hindi or English each three letters are, counted from the words above."""
    from collections import Counter
    from math import log
    parts = lambda w: [f'^{w}$'[i:i + n] for n in (2, 3) for i in range(len(w) + 3 - n)]  # noqa: E731
    hi = Counter(p for w in ROMAN if w not in MAYBE for p in parts(w))
    en = Counter(p for w in _EN | ENGLISH | set(LOAN) - {'doom'} for p in parts(w))
    h, e, n = sum(hi.values()), sum(en.values()), len(hi | en)
    return {p: log((hi[p] + .4) / (h + .4 * n)) - log((en[p] + .4) / (e + .4 * n)) for p in hi | en}, log(e / h)


def looks_hindi(word: str) -> bool:
    table, unknown = _shapes()
    w = f'^{word}$'
    return word not in _EN and word not in ENGLISH and sum(table.get(w[i:i + n], unknown * .2) for n in (2, 3) for i in range(len(w) + 1 - n)) > 1.0


HINDI_ENDING = re.compile(r'(enge|unga|ungi|oonga|oongi|ega|egi|iye|iyega|aao|aaye|aata|aati|aate|taa|naa|kar|waala|wala|wale|wali|iyan|iyaan|eein|ein|[jkgdb]ha|[jkgdb]he|[jkgdb]hi|[jkgdb]ho|aya|aye|ayi)$')


def _latin(t: str, own: dict[str, str], around: bool = False) -> str:
    low = [w.lower() for w in re.findall(r"[A-Za-z]+(?:'[a-z]+)?", t)]
    hindi = 2 * around + sum(w in ROMAN and w not in MAYBE for w in low) + len(re.findall(r'[ऀ-ॣ॰-ॿ]+', t))
    english = sum(w in ENGLISH for w in low)

    def one(m: re.Match) -> str:
        w = m[0]
        k = w.lower()
        if k in own:
            return own[k]
        if w.isupper() and 1 < len(w) <= 5 and k not in SPELL_AS_WORD and k not in LOAN and not (k in ROMAN and t.upper() == t):
            return ' '.join(LETTERS[c] for c in k)
        if hindi and k in ROMAN and (k not in MAYBE or hindi > english):
            return ROMAN[k]
        if k in LOAN:
            return LOAN[k]
        if hindi > english and len(k) > 2 and (looks_hindi(k) or len(k) > 4 and HINDI_ENDING.search(k) and k not in _EN and k not in ENGLISH):
            return _roman(k)
        return w  # an English word: it keeps its own sounds
    return re.sub(r"[A-Za-z]+(?:'[a-z]+)?", one, t)


def is_hindi(text: str) -> bool:
    return bool(re.search(r'[\u0904-\u0939]', text)) or any(w in ROMAN and w not in MAYBE for w in re.findall(r'[a-z]+', text.lower()))


def say(text: str, own: dict[str, str] | None = None, around: bool = False) -> str:
    """The text as it is read aloud. own: {word: how to say it}. around: the text is a piece of a Hindi sentence."""
    own = {unicodedata.normalize('NFC', k.lower()): v for k, v in (own or {}).items()}
    t = unicodedata.normalize('NFC', text.translate({0x966 + i: str(i) for i in range(10)}))
    if own:  # longest first, whole words only
        t = re.sub('(?<![\\wऀ-ॿ])(' + '|'.join(re.escape(k) for k in sorted(own, key=len, reverse=True)) + ')(?![\\wऀ-ॿ])', lambda m: own[m[0].lower()], t, flags=re.I)
    t = re.sub(r'https?://\S+', ' ', t)
    t = re.sub(r'\b([\w-]+)\.(com|in|org|ai|io)\b', lambda m: f"{m[1]} डॉट {dict(com='कॉम', org='ऑर्ग', **{'in': 'इन'}).get(m[2].lower()) or ' '.join(LETTERS[c] for c in m[2].lower())}", t, flags=re.I)
    t = _numbers(t)
    t = re.sub(r'\b(\w+)-(?=\w)', r'\1 ', t)
    for a, b in SHORT.items():
        t = t.replace(a, b)
    t = ''.join(p if i % 2 else _latin(p, own, around) for i, p in enumerate(re.split(r'([।.!?\n]+)', t)))
    t = re.sub(r'[ऀ-ॣ॰-ॿ]+', lambda m: DOTS.get(m[0], m[0]), unicodedata.normalize('NFC', t))
    t = re.sub(r'[^\w\sऀ-ॿ।,.!?;:\'"—…-]', ' ', t)
    return re.sub(r'\s+([।,.!?;:])', r'\1', re.sub(r'\s+', ' ', t)).strip()


# ---------------------------------------------------------------- sounds
# The spellings of the sounds follow what Kokoro's Hindi voices learned from.
CONS = {'क': 'k', 'ख': 'kʰ', 'ग': 'ɡ', 'घ': 'ɡʰ', 'ङ': 'ŋ', 'च': 'c', 'छ': 'cʰ', 'ज': 'ɟ', 'झ': 'ɟʰ', 'ञ': 'ɲ', 'ट': 'ʈ', 'ठ': 'ʈʰ', 'ड': 'ɖ', 'ढ': 'ɖʰ', 'ण': 'ɳ', 'त': 't', 'थ': 'tʰ', 'द': 'd', 'ध': 'dʰ', 'न': 'n', 'प': 'p',
        'फ': 'pʰ', 'ब': 'b', 'भ': 'bʰ', 'म': 'm', 'य': 'j', 'र': 'ɾ', 'ल': 'l', 'ळ': 'l', 'व': 'ʋ', 'श': 'ʃ', 'ष': 'ʃ', 'स': 's', 'ह': 'h'}
DOTTED = {'क': 'k', 'ख': 'kʰ', 'ग': 'ɡ', 'ज': 'z', 'ड': 'r.', 'ढ': 'r.h', 'फ': 'f', 'य': 'j'}
SIGNS = {'ा': 'aː', 'ि': 'ɪ', 'ी': 'iː', 'ु': 'ʊ', 'ू': 'uː', 'े': 'eː', 'ै': 'ɛː', 'ो': 'oː', 'ौ': 'ɔː', 'ॉ': 'ɔ', 'ॅ': 'ɛ', 'ृ': 'ɾɪ', 'ॆ': 'e', 'ॊ': 'o'}
FULL = {'अ': 'ə', 'आ': 'aː', 'इ': 'ɪ', 'ई': 'iː', 'उ': 'ʊ', 'ऊ': 'uː', 'ए': 'eː', 'ऐ': 'ɛː', 'ओ': 'oː', 'औ': 'ɔː', 'ऑ': 'ɔ', 'ऍ': 'ɛ', 'ॲ': 'ɛ', 'ऋ': 'ɾɪ'}
LIGHT = set('है हैं हूँ हो में की के का को से पर पे और ने भी ही तो कि था थी थे जो ये वो या ना'.split())  # carry no stress
IRREGULAR = {'बहुत': 'bˈʌhʊt', 'और': 'ɔːɾ', 'हैं': 'hɛ̃', 'है': 'hɛː', 'में': 'mẽː', 'मैं': 'mɛ̃', 'भैया': 'bʰˈɛːjaː', 'रुपये': 'ɾˈʊpəjˌeː', 'रुपए': 'ɾˈʊpəjˌeː', 'नहीं': 'nəhˈĩː', 'छह': 'cʰˈɛː',
             'ग्यारह': 'ɡjˈaːɾə', 'बारह': 'bˈaːɾə', 'तेरह': 'tˈeːɾə', 'पंद्रह': 'pˈʌndɾə', 'सोलह': 'sˈoːlə', 'सत्रह': 'sˈʌtɾə', 'अठारह': 'əʈʰˈaːɾə', 'चौदह': 'cˈɔːdə', 'डब्ल्यू': 'ɖˈʌbljuː',
             'ज़िंदगी': 'zˈɪndɡi', 'सिंह': 'sˈɪŋɡʰ', 'ऐप': 'ˈɛp', 'ऐप्स': 'ˈɛps', 'वॉट्सऐप': 'ʋˈɔʈsɛp'}
IRREGULAR = {unicodedata.normalize('NFC', k): v for k, v in IRREGULAR.items()}
LIGHT = {unicodedata.normalize('NFC', k) for k in LIGHT}
DOTS = {unicodedata.normalize('NFC', k): unicodedata.normalize('NFC', v) for k, v in DOTS.items()}
NUKTA, VIRAMA = '़', '्'


def _syllables(word: str) -> list[list]:
    """[consonants before it, vowel ('' when silent), nose] for every letter group."""
    out: list[list] = []
    joining = False
    word = unicodedata.normalize('NFD', word)  # the dot below becomes a character of its own
    for i, ch in enumerate(word):
        if ch in CONS:
            s = DOTTED.get(ch, CONS[ch]) if word[i + 1:i + 2] == NUKTA else CONS[ch]
            if joining and out:
                out[-1][0].append(s)
                joining = False
            else:
                out.append([[s], 'ə', ''])
        elif ch == VIRAMA:
            joining = True
        elif ch in SIGNS and out:
            out[-1][1] = SIGNS[ch]
        elif ch in FULL:
            out.append([[], FULL[ch], ''])
        elif ch in 'ंँ' and out:
            out[-1][2] = ch
        elif ch == 'ः' and out:
            out.append([['h'], '', ''])
    if joining and out:
        out[-1][1] = ''
    return out


PLACE = {'k': 'ŋ', 'ɡ': 'ŋ', 'c': 'ɲ', 'ɟ': 'ɲ', 'ʈ': 'ɳ', 'ɖ': 'ɳ', 't': 'n', 'd': 'n', 'p': 'm', 'b': 'm'}


@lru_cache(4096)
def word_sounds(word: str) -> str:
    word = unicodedata.normalize('NFC', word)
    if word in IRREGULAR:
        return IRREGULAR[word]
    s = _syllables(word)
    if not s:
        return ''
    last = len(s) - 1

    def short(i: int) -> bool:
        return s[i][1] == 'ə' and not s[i][2]

    # the short a at the end is silent, except after a joined y: राज्य, वाक्य
    if last and short(last) and not (len(s[last][0]) > 1 and s[last][0][-1] == 'j'):
        s[last][1] = ''
    # between single consonants with a vowel on both sides it is silent too, counted from the end: समझना, पहले
    for i in range(last - 1, 0, -1):
        a, b, before = s[i], s[i + 1], s[i - 1]
        loan = len(a[0]) == 2 and a[0][0] == 'ɾ' and a[0][1] in ('ʈ', 'ɖ')  # पोर्टफ़ोलियो, पार्टनर
        if short(i) and (len(a[0]) == 1 or loan) and len(b[0]) == 1 and b[1] and before[1] and before[2] != 'ं' and (a[0][0] != 'j' or 'ː' in before[1]) and not (i + 1 == last and b[1] in ('ɪ', 'ʊ')):
            a[1] = ''
    sounds: list[list[str]] = []  # [start, vowel, rest of the syllable]
    for i, (onset, vowel, nose) in enumerate(s):
        begin = ''.join(onset).replace('ɟɲ', 'ɡj')
        begin = re.sub(r'(k|ɡ|c|ɟ|ʈ|ɖ|t|d|n|p|b|m|l|s|ʃ|z|f|ɾ|j|ʋ)\1(?!ʰ)', r'\1ː', begin)
        close = ''
        if nose:
            following = s[i + 1][0][0][0] if i < last and s[i + 1][0] else ''
            if nose == 'ं' and following in PLACE and vowel in ('ə', 'ɪ', 'ʊ', 'ɔ', 'ɛ', 'eː') and not (vowel == 'eː' and i + 1 == last):
                close = PLACE[following]  # the nose sound of the next consonant
            elif nose == 'ं' and following and vowel in ('ə', 'ɪ', 'ʊ'):
                close = 'm' if following == 'ʋ' else 'n'
            elif vowel:
                vowel = vowel[0] + '̃' + vowel[1:]
        if vowel or not sounds:
            sounds.append([begin, vowel, close])
        else:
            sounds[-1][2] += begin
    # stress: the heaviest syllable, the later one of two equals, the last one only when it is heavier still
    def weight(i: int) -> float:
        v, c = sounds[i][1], sounds[i][2]
        after = sounds[i + 1][0] if i + 1 < len(sounds) else ''
        closed = len(re.sub('[ʰ.ː]', '', c)) + (1 if len(re.sub('[ʰː.h]', '', after)) > 1 or 'ː' in after else 0)
        full = (2 if 'ː' in v else 1) + min(closed, 2)
        if v == 'ɪ' and after in ('', 'j') and i == len(sounds) - 2 and i:
            full -= 0.5  # रखिए, देखिए: the polite ending is light
        return full - (0 if i < len(sounds) - 1 else 0.9 if full > 2 else 1.1)

    best = max(range(len(sounds)), key=lambda i: (weight(i), i)) if len(sounds) > 1 else 0
    out = ''
    for i, (b, v, c) in enumerate(sounds):
        if i == len(sounds) - 1 and not c and v == 'iː':
            v = 'i'
        if i == best and word not in LIGHT:
            v = 'ˈ' + v.replace('ə', 'ʌ')
        elif i == len(sounds) - 1 and i and not c and len(v) > 1 and best < i:
            v = 'ˌ' + v  # a long last vowel keeps its length
        out += b + v + c
    return out


INDIAN = [('əʊ', 'oː'), ('oʊ', 'oː'), ('eɪ', 'eː'), ('eə', 'ɛːɾ'), ('ɪə', 'ɪjəɾ'), ('ʊə', 'uːɾ'), ('aɪə', 'aːjəɾ'), ('aɪ', 'aːɪ'), ('aʊ', 'aːʊ'), ('ɔɪ', 'ɔːɪ'), ('ɜː', 'əɾ'), ('ɑː', 'aː'), ('æ', 'ɛː'), ('ɒ', 'ɔ'), ('ɐ', 'ə'), ('ᵻ', 'ɪ'),
          ('t', 'ʈ'), ('d', 'ɖ'), ('ɹ', 'ɾ'), ('w', 'ʋ'), ('v', 'ʋ'), ('ʒ', 'z'), ('ɫ', 'l'), ('ʔ', ''), ('g', 'ɡ')]
HELD = (('tʃ', '\x01', 'c'), ('dʒ', '\x02', 'ɟ'), ('θ', '\x03', 'tʰ'), ('ð', '\x04', 'd'))


@lru_cache(4096)
def english_sounds(word: str) -> str:
    """An English word the way it is said in an Indian sentence."""
    from studio_voice_model import spell
    s = spell(word, 'en-gb')
    for a, mark, _ in HELD:
        s = s.replace(a, mark)
    for a, b in INDIAN:
        s = s.replace(a, b)
    for _, mark, b in HELD:
        s = s.replace(mark, b)
    if re.search(r'(er|or|ar|re)$', word.lower()) and s[-1:] in ('ə', 'ː'):  # the r is heard in India
        s += 'ɾ'
    return s


def sounds(said: str) -> str:
    """Sounds of a text that say() has prepared."""
    out: list[str] = []
    for m in re.finditer(r"[ऀ-ॣ॰-ॿ]+|[A-Za-z']+|[।,.!?;:—…]", said):
        w = m[0]
        if w[0] in '।,.!?;:—…':
            if out:
                out[-1] += {'।': '.', '—': ','}.get(w, w)
        else:
            out.append(word_sounds(w) if 'ऀ' <= w[0] <= 'ॿ' else english_sounds(w))
    # Kokoro knows the nose mark only as a character of its own
    return unicodedata.normalize('NFD', re.sub(r'([.,!?;:…])[.,!?;:…]+', r'\1', ' '.join(x for x in out if x)))


def phonemes(text: str, own: dict[str, str] | None = None) -> str:
    return sounds(say(text, own))
