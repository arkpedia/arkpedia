/*
 * The companion's own tip language: a picker on the companion that reads its tips, setup
 * sentences and button labels in one of thirteen languages, older than the site's language
 * layer and wider than it (German, Spanish, Thai and the rest have no site language).
 *
 * The English is the site's catalogue (strings.ts), and these tables are keyed by its message
 * keys. A reader who never touched the picker reads the companion in the site's language; one
 * who picked a language here reads these tables, English where a table has no entry.
 */

/** Every language the tip system can be read in, in the order the picker
 *  lists them -- English first (the source language), then the requested
 *  set. */
export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'ru', name: 'Русский' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
  { code: 'th', name: 'ไทย' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'zh', name: '中文' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Bahasa Malaysia' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'pt', name: 'Português' },
];

/**
 * Translations of the tip set, keyed by the tips' message keys in strings.ts. Deliberately
 * the shorter, more universal tips only -- the eight long per-alliance core tips and the
 * Isomorph reminder are not in these tables, and a key a language does not have reads
 * English rather than nothing.
 *
 * Game-specific terms (alliance names, Dispatch, Star, Committed) are kept
 * in English within each translated sentence. This tool has no verified
 * source for how the game itself localizes those terms in each of these
 * languages, and guessing wrong would read as a DIFFERENT mechanic than the
 * one on the player's own screen -- worse than leaving the term as the word
 * they already recognise from the game.
 */
const TIP_TRANSLATIONS: Record<string, Record<string, string>> = {
  ru: {
    'tip.tier.III': 'Теперь можно пробовать тройные копии (повышение). С 3 по 4 уровень Dispatch нужно охотиться за «звёздными» операторами (Star). Это «Committed»-операторы, которые заставляют вас играть за основной альянс. Получив хотя бы одного, можно полностью посвятить себя этому альянсу. Затемнённых операторов не рекомендуется брать, пока вы не нашли «Committed»-операторов, которые с ними сочетаются через альянсы.',
    'tip.tier.IV': 'Нужно активно охотиться за «Committed»-операторами (звёздными). Если вы играете в кооперативе, следите, к чему стремятся ваши товарищи по команде, чтобы не играть за один и тот же альянс. Пул операторов в этом режиме общий.',
    'tip.star1': 'Теперь вы можете играть за этот основной альянс. Вы всё ещё можете выбрать другого «Committed»-оператора, если захотите резко сменить направление. Набрав 3 операторов, вы сможете закрепить этот альянс.',
    'tip.star2': 'У вас 2 «Committed»-оператора — уберите/продайте одного, чтобы определиться, за какой core вы играете.',
    'tip.locked': 'Этот основной альянс успешно закреплён. Удачной охоты за оставшейся командой!',
    'tip.unlocked': 'Этот основной альянс ещё не закреплён — нужен «Committed»-оператор, чтобы окончательно определиться. Иначе может понадобиться резко сменить направление, найдя «Committed»-оператора другого основного альянса.',
  },
  fr: {
    'tip.tier.III': 'Vous pouvez maintenant tenter les triples exemplaires (promotion). Du niveau 3 à 4 de Dispatch, il faut chasser les opérateurs Étoile (Star). Ce sont des opérateurs «\u00a0Engagés\u00a0» (Committed) qui vous font jouer l\u2019alliance principale. Dès que vous en obtenez un, vous pouvez pleinement vous engager dans cette alliance. Les opérateurs grisés ne sont pas recommandés tant que vous n\u2019avez pas trouvé les opérateurs «\u00a0Engagés\u00a0» qui se synergisent avec eux via les alliances.',
    'tip.tier.IV': 'Vous devez chasser activement les opérateurs «\u00a0Engagés\u00a0» (les opérateurs Étoile). En coopératif, faites attention à l\u2019alliance vers laquelle vos coéquipiers s\u2019engagent, pour ne pas jouer la même. Les pools d\u2019opérateurs sont partagés dans ce mode.',
    'tip.star1': 'Vous pouvez maintenant jouer cette alliance principale. Vous pouvez encore choisir un autre opérateur «\u00a0Engagé\u00a0» pour changer brusquement de direction. Une fois 3 opérateurs obtenus, vous pouvez verrouiller cette alliance.',
    'tip.star2': 'Vous avez 2 opérateurs «\u00a0Engagés\u00a0»\u00a0: retirez/vendez-en un pour décider quelle alliance principale vous jouez.',
    'tip.locked': 'Cette alliance principale est verrouillée avec succès. Bonne chasse pour compléter l\u2019équipe\u00a0!',
    'tip.unlocked': 'Cette alliance principale n\u2019est pas encore verrouillée\u00a0: il vous faut un opérateur «\u00a0Engagé\u00a0» pour vraiment vous fixer. Sinon, vous devrez peut-être changer brusquement de direction en trouvant un opérateur «\u00a0Engagé\u00a0» d\u2019une autre alliance principale.',
  },
  de: {
    'tip.tier.III': 'Jetzt kannst du dreifache Kopien (Beförderung) versuchen. Von Dispatch-Stufe 3 auf 4 musst du nach Stern-Operators (Star) jagen. Das sind „Committed“-Operators, die dich dazu bringen, die Hauptallianz zu spielen. Sobald du einen erhältst, kannst du dich voll auf diese Allianz festlegen. Ausgegraute Operators werden nicht empfohlen, bis du die „Committed“-Operators gefunden hast, die über die Allianzen mit ihnen zusammenwirken.',
    'tip.tier.IV': 'Du musst aggressiv nach „Committed“-Operators (den Stern-Operators) jagen. Achte im Koop-Modus darauf, worauf sich deine Mitspieler festlegen, um nicht dieselbe Allianz zu spielen. Die Operator-Pools werden in diesem Modus geteilt.',
    'tip.star1': 'Du kannst jetzt diese Hauptallianz spielen. Du kannst noch einen weiteren „Committed“-Operator wählen, falls du plötzlich wechseln willst. Sobald du 3 Operators hast, kannst du diese Allianz festschreiben.',
    'tip.star2': 'Du hast 2 „Committed“-Operators — entferne/verkaufe einen, um zu entscheiden, welche Hauptallianz du spielst.',
    'tip.locked': 'Diese Hauptallianz wurde erfolgreich festgeschrieben. Viel Erfolg bei der Jagd nach dem restlichen Team!',
    'tip.unlocked': 'Diese Hauptallianz ist noch nicht festgeschrieben — du brauchst den „Committed“-Operator, um dich wirklich festzulegen. Sonst musst du vielleicht plötzlich wechseln, indem du einen „Committed“-Operator einer anderen Hauptallianz findest.',
  },
  es: {
    'tip.tier.III': 'Ahora puedes intentar triples copias (ascenso). Del nivel 3 al 4 de Dispatch necesitas cazar operadores Estrella (Star). Son operadores «Comprometidos» (Committed) que te hacen jugar la alianza principal. En cuanto consigas uno, puedes volcarte por completo en esa alianza. No se recomienda obtener operadores en gris hasta que hayas encontrado los operadores «Comprometidos» que sinergizan con ellos mediante las alianzas.',
    'tip.tier.IV': 'Debes cazar agresivamente operadores «Comprometidos» (los operadores Estrella). En modo cooperativo, presta atención a hacia qué alianza se están comprometiendo tus compañeros para no jugar la misma. Los pools de operadores se comparten en este modo de juego.',
    'tip.star1': 'Ahora puedes jugar esta alianza principal. Aún puedes elegir otro operador «Comprometido» si quieres cambiar de repente. Una vez que consigas 3 operadores, puedes cerrar esta alianza.',
    'tip.star2': 'Tienes 2 operadores «Comprometidos»; quita/vende uno para decidir con qué alianza principal vas a jugar.',
    'tip.locked': 'Esta alianza principal quedó cerrada con éxito. ¡Buena caza para completar el equipo!',
    'tip.unlocked': 'Esta alianza principal aún no está cerrada; necesitas al operador «Comprometido» para asentarte de verdad. Si no, puede que debas cambiar de repente encontrando un operador «Comprometido» de otra alianza principal.',
  },
  th: {
    'tip.tier.III': 'ตอนนี้คุณลองไล่ล่าสามชุด (เลื่อนขั้น) ได้แล้ว ตั้งแต่ Dispatch ระดับ 3 ถึง 4 คุณต้องล่าโอเปอเรเตอร์ดาว (Star) ซึ่งเป็นโอเปอเรเตอร์ "Committed" ที่ทำให้คุณเล่นพันธมิตรหลักนั้นจริงจัง เมื่อได้มาหนึ่งตัวแล้ว คุณสามารถทุ่มเทให้กับพันธมิตรนั้นได้เต็มที่ โอเปอเรเตอร์ที่เป็นสีเทาไม่แนะนำให้ได้มาจนกว่าจะพบโอเปอเรเตอร์ "Committed" ที่เข้ากันได้ผ่านพันธมิตร',
    'tip.tier.IV': 'คุณต้องไล่ล่าโอเปอเรเตอร์ "Committed" (โอเปอเรเตอร์ดาว) อย่างจริงจัง หากเล่นโหมดร่วมมือ โปรดสังเกตว่าเพื่อนร่วมทีมกำลังผูกมัดกับพันธมิตรใด เพื่อจะได้ไม่เล่นพันธมิตรเดียวกัน พูลโอเปอเรเตอร์ถูกใช้ร่วมกันในโหมดนี้',
    'tip.star1': 'ตอนนี้คุณสามารถเล่นพันธมิตรหลักนี้ได้แล้ว คุณยังสามารถเลือกโอเปอเรเตอร์ "Committed" ตัวอื่นได้หากต้องการเปลี่ยนทิศทางกะทันหัน เมื่อได้โอเปอเรเตอร์ครบ 3 ตัวแล้ว คุณสามารถล็อกพันธมิตรนี้ได้',
    'tip.star2': 'คุณมีโอเปอเรเตอร์ "Committed" 2 ตัว โปรดถอด/ขายตัวหนึ่งออกเพื่อตัดสินใจว่าจะเล่นพันธมิตรหลักใด',
    'tip.locked': 'พันธมิตรหลักนี้ถูกล็อกสำเร็จแล้ว ขอให้ล่าทีมที่เหลือให้สนุก!',
    'tip.unlocked': 'พันธมิตรหลักนี้ยังไม่ถูกล็อก คุณต้องได้โอเปอเรเตอร์ "Committed" เพื่อให้แน่วแน่จริงๆ ไม่เช่นนั้นอาจต้องเปลี่ยนทิศทางกะทันหันโดยหาโอเปอเรเตอร์ "Committed" ของพันธมิตรหลักอื่น',
  },
  ja: {
    'tip.tier.III': 'ここからは3凸（昇進）を狙っても構いません。Dispatchレベル3から4の間は「スター」オペレーターを探す必要があります。これはコア陣営を本格的にプレイさせる『Committed』オペレーターです。1体でも手に入れば、その陣営に全力を注げます。灰色表示のオペレーターは、陣営を通じて相乗効果のある『Committed』オペレーターを見つけるまでは、入手を推奨しません。',
    'tip.tier.IV': '『Committed』オペレーター（スターオペレーター）を積極的に狙う必要があります。協力プレイの場合は、チームメイトがどの陣営にコミットしているか確認し、同じ陣営にならないよう注意してください。このモードではオペレータープールは共有されます。',
    'tip.star1': 'このコア陣営をプレイできるようになりました。急な方向転換をしたい場合は、別の『Committed』オペレーターを選ぶこともできます。3体揃えば、この陣営を確定できます。',
    'tip.star2': '『Committed』オペレーターが2体います。どちらのコア陣営でプレイするか決めるため、片方を外す/売却してください。',
    'tip.locked': 'このコア陣営の確定に成功しました。残りのチームを楽しく探しましょう！',
    'tip.unlocked': 'このコア陣営はまだ確定していません。本当に定着させるには『Committed』オペレーターが必要です。さもないと、別のコア陣営の『Committed』オペレーターを見つけて急遽方向転換する必要があるかもしれません。',
  },
  ko: {
    'tip.tier.III': '이제 3중 카피(승급)를 시도해도 됩니다. Dispatch 레벨 3에서 4까지는 스타(Star) 오퍼레이터를 찾아야 합니다. 이들은 코어 진영을 실제로 플레이하게 만드는 \'Committed\' 오퍼레이터입니다. 한 명이라도 얻으면 그 코어 진영에 완전히 전념할 수 있습니다. 회색으로 표시된 오퍼레이터는 진영을 통해 시너지를 내는 \'Committed\' 오퍼레이터를 찾기 전까지는 획득을 권장하지 않습니다.',
    'tip.tier.IV': '\'Committed\' 오퍼레이터(스타 오퍼레이터)를 적극적으로 찾아야 합니다. 협동 모드라면 같은 진영을 플레이하지 않도록 팀원들이 어떤 진영에 커밋하고 있는지 주의 깊게 살펴보세요. 이 모드에서는 오퍼레이터 풀이 공유됩니다.',
    'tip.star1': '이제 이 코어 진영을 플레이할 수 있습니다. 갑자기 방향을 바꾸고 싶다면 다른 \'Committed\' 오퍼레이터를 선택할 수도 있습니다. 오퍼레이터 3명을 확보하면 이 진영을 확정할 수 있습니다.',
    'tip.star2': '\'Committed\' 오퍼레이터가 2명 있습니다. 어느 코어 진영을 플레이할지 결정하기 위해 한 명을 제거/판매하세요.',
    'tip.locked': '이 코어 진영이 성공적으로 확정되었습니다. 남은 팀원을 즐겁게 찾아보세요!',
    'tip.unlocked': '이 코어 진영은 아직 확정되지 않았습니다. 진짜로 정착하려면 \'Committed\' 오퍼레이터가 필요합니다. 그렇지 않으면 다른 코어 진영의 \'Committed\' 오퍼레이터를 찾아 갑자기 방향을 바꿔야 할 수도 있습니다.',
  },
  zh: {
    'tip.tier.III': '现在可以尝试三凸（精英化）了。从 Dispatch 3 级到 4 级，你需要寻找星标（Star）干员，也就是能让你真正投入核心阵营的『Committed』干员。只要获得一个，就可以完全投入该阵营。在你找到通过阵营与其产生联动的『Committed』干员之前，不建议获取灰色显示的干员。',
    'tip.tier.IV': '你需要积极寻找『Committed』干员（星标干员）。如果是合作模式，请留意队友正在投入哪个阵营，以免与他们重复。此模式下干员池是共享的。',
    'tip.star1': '现在你可以投入这个核心阵营了。如果想临时改变方向，仍然可以选择另一个『Committed』干员。一旦凑齐 3 名干员，就可以锁定这个阵营。',
    'tip.star2': '你有 2 名『Committed』干员，请移除/出售一个，以决定要玩哪个核心阵营。',
    'tip.locked': '这个核心阵营已成功锁定。祝你顺利凑齐剩余队伍！',
    'tip.unlocked': '这个核心阵营尚未锁定，你需要一名『Committed』干员才能真正确定下来。否则可能需要通过找到另一个核心阵营的『Committed』干员来临时改变方向。',
  },
  id: {
    'tip.tier.III': 'Sekarang kamu bisa mencoba triple copy (promosi). Dari Dispatch level 3 ke 4, kamu perlu memburu operator Bintang (Star). Ini adalah operator \'Committed\' yang membuatmu benar-benar memainkan aliansi inti. Begitu kamu mendapat satu, kamu bisa sepenuhnya fokus ke aliansi tersebut. Operator yang berwarna abu-abu tidak disarankan untuk didapatkan sampai kamu menemukan operator \'Committed\' yang bersinergi dengan mereka lewat aliansi.',
    'tip.tier.IV': 'Kamu perlu berburu operator \'Committed\' (operator Bintang) secara agresif. Jika bermain mode co-op, perhatikan aliansi mana yang sedang dikomit oleh rekan timmu agar tidak memainkan aliansi yang sama. Pool operator dibagikan bersama dalam mode ini.',
    'tip.star1': 'Sekarang kamu bisa memainkan aliansi inti ini. Kamu masih bisa memilih operator \'Committed\' lain jika ingin berpindah arah secara mendadak. Setelah mendapat 3 operator, kamu bisa mengunci aliansi ini.',
    'tip.star2': 'Kamu punya 2 operator \'Committed\', silakan lepas/jual salah satu untuk memutuskan aliansi inti mana yang ingin dimainkan.',
    'tip.locked': 'Aliansi inti ini berhasil dikunci. Selamat berburu untuk melengkapi timmu!',
    'tip.unlocked': 'Aliansi inti ini belum terkunci, kamu perlu operator \'Committed\' untuk benar-benar memantapkannya. Jika tidak, kamu mungkin perlu berpindah arah secara mendadak dengan mencari operator \'Committed\' dari aliansi inti lain.',
  },
  ms: {
    'tip.tier.III': 'Sekarang anda boleh cuba salinan tiga (promosi). Dari Dispatch tahap 3 ke 4, anda perlu memburu operator Bintang (Star). Ini ialah operator \'Committed\' yang menjadikan anda benar-benar bermain gabungan teras itu. Sebaik sahaja anda dapat seorang, anda boleh menumpukan sepenuhnya kepada gabungan tersebut. Operator berwarna kelabu tidak disyorkan untuk didapatkan sehingga anda menemui operator \'Committed\' yang bersinergi dengan mereka melalui gabungan.',
    'tip.tier.IV': 'Anda perlu memburu operator \'Committed\' (operator Bintang) secara agresif. Jika bermain mod kerjasama, perhatikan gabungan mana rakan sepasukan anda sedang komited supaya tidak bermain gabungan yang sama. Kumpulan operator dikongsi bersama dalam mod ini.',
    'tip.star1': 'Sekarang anda boleh bermain gabungan teras ini. Anda masih boleh pilih operator \'Committed\' lain jika mahu bertukar arah secara mendadak. Sebaik sahaja mendapat 3 operator, anda boleh kunci gabungan ini.',
    'tip.star2': 'Anda mempunyai 2 operator \'Committed\', sila buang/jual seorang untuk memutuskan gabungan teras mana yang anda mahu mainkan.',
    'tip.locked': 'Gabungan teras ini berjaya dikunci. Selamat memburu untuk melengkapkan pasukan anda!',
    'tip.unlocked': 'Gabungan teras ini belum dikunci — anda perlukan operator \'Committed\' untuk benar-benar mengukuhkannya. Jika tidak, anda mungkin perlu bertukar arah secara mendadak dengan mencari operator \'Committed\' daripada gabungan teras lain.',
  },
  vi: {
    'tip.tier.III': 'Giờ bạn có thể thử bản sao thứ ba (thăng cấp). Từ Dispatch cấp 3 đến 4, bạn cần săn operator Sao (Star). Đây là các operator \'Committed\' khiến bạn thực sự chơi liên minh cốt lõi đó. Chỉ cần có một, bạn có thể dồn toàn lực vào liên minh đó. Không nên lấy các operator bị làm mờ cho đến khi bạn tìm được operator \'Committed\' cộng hưởng với họ qua các liên minh.',
    'tip.tier.IV': 'Bạn cần tích cực săn các operator \'Committed\' (operator Sao). Nếu chơi chế độ hợp tác, hãy chú ý xem đồng đội đang cam kết liên minh nào để tránh trùng. Nguồn operator được chia sẻ trong chế độ này.',
    'tip.star1': 'Giờ bạn có thể chơi liên minh cốt lõi này. Bạn vẫn có thể chọn một operator \'Committed\' khác nếu muốn đột ngột đổi hướng. Khi có đủ 3 operator, bạn có thể khóa liên minh này.',
    'tip.star2': 'Bạn có 2 operator \'Committed\', hãy gỡ/bán bớt một để quyết định sẽ chơi liên minh cốt lõi nào.',
    'tip.locked': 'Liên minh cốt lõi này đã được khóa thành công. Chúc săn tốt phần đội hình còn lại!',
    'tip.unlocked': 'Liên minh cốt lõi này chưa được khóa — bạn cần operator \'Committed\' để thực sự ổn định. Nếu không, bạn có thể phải đột ngột đổi hướng bằng cách tìm operator \'Committed\' của một liên minh cốt lõi khác.',
  },
  pt: {
    'tip.tier.III': 'Agora você pode tentar triplicatas (promoção). Do nível 3 ao 4 de Dispatch, você precisa caçar operadores Estrela (Star). Estes são operadores \'Comprometidos\' (Committed) que fazem você realmente jogar a aliança principal. Assim que conseguir um, pode se dedicar totalmente a essa aliança. Operadores acinzentados não são recomendados até você encontrar os operadores \'Comprometidos\' que sinergizam com eles através das alianças.',
    'tip.tier.IV': 'Você precisa caçar agressivamente operadores \'Comprometidos\' (os operadores Estrela). No modo cooperativo, preste atenção em qual aliança seus companheiros de equipe estão se comprometendo, para não jogar a mesma. Os pools de operadores são compartilhados neste modo.',
    'tip.star1': 'Agora você pode jogar esta aliança principal. Ainda pode escolher outro operador \'Comprometido\' se quiser mudar de direção repentinamente. Assim que conseguir 3 operadores, pode travar esta aliança.',
    'tip.star2': 'Você tem 2 operadores \'Comprometidos\'; remova/venda um para decidir com qual aliança principal você vai jogar.',
    'tip.locked': 'Esta aliança principal foi travada com sucesso. Boa caçada para completar o time!',
    'tip.unlocked': 'Esta aliança principal ainda não foi travada — você precisa do operador \'Comprometido\' para realmente se firmar. Caso contrário, pode precisar mudar de direção repentinamente encontrando um operador \'Comprometido\' de outra aliança principal.',
  },
};


/**
 * Translations for the setup wizard's own step instructions -- the three sentences telling
 * the player what each step is for. Same fallback: no entry for a language reads English.
 *
 * The bans instruction embeds the Setup button's own name mid-sentence: `{setup}` marks where
 * it goes, and the page puts the button's label there in bold.
 */
const SETUP_TRANSLATIONS: Record<string, Record<string, string>> = {
  ru: {
    'setup.poolsSay': 'Выберите 2 (одиночный режим) или 3 (командный режим) группы врагов, которые встретятся в вашем забеге.',
    'setup.bansSay': 'Выберите альянсы, которые ограничены. Вы можете вернуться сюда во время забега — кнопка {setup} снова открывает этот шаг.',
    'setup.strategySay': 'Выберите используемую стратегию.',
  },
  fr: {
    'setup.poolsSay': 'Sélectionnez les 2 (simulation solo) ou 3 (simulation en équipe) groupes d\u2019ennemis qui apparaissent dans votre partie.',
    'setup.bansSay': 'Sélectionnez les alliances restreintes. Vous pouvez revenir ici pendant la partie \u2014 le bouton {setup} rouvre cette étape.',
    'setup.strategySay': 'Sélectionnez la stratégie que vous utilisez.',
  },
  de: {
    'setup.poolsSay': 'Wähle die 2 (Solo-Simulation) oder 3 (Team-Simulation) Feindgruppen, die in deinem Lauf vorkommen.',
    'setup.bansSay': 'Wähle die eingeschränkten Allianzen. Du kannst während des Laufs hierher zurückkehren — der {setup}-Button öffnet diesen Schritt erneut.',
    'setup.strategySay': 'Wähle die Strategie, die du verwendest.',
  },
  es: {
    'setup.poolsSay': 'Selecciona los 2 (simulación en solitario) o 3 (simulación en equipo) grupos de enemigos que aparecen en tu partida.',
    'setup.bansSay': 'Selecciona las alianzas restringidas. Puedes volver aquí durante la partida: el botón {setup} reabre este paso.',
    'setup.strategySay': 'Selecciona la estrategia que estás usando.',
  },
  th: {
    'setup.poolsSay': 'เลือกกลุ่มศัตรู 2 กลุ่ม (จำลองเดี่ยว) หรือ 3 กลุ่ม (จำลองทีม) ที่จะปรากฏในรอบของคุณ',
    'setup.bansSay': 'เลือกพันธมิตรที่ถูกจำกัด คุณสามารถกลับมาที่นี่ระหว่างรอบได้ — ปุ่ม {setup} จะเปิดขั้นตอนนี้อีกครั้ง',
    'setup.strategySay': 'เลือกกลยุทธ์ที่คุณกำลังใช้',
  },
  ja: {
    'setup.poolsSay': 'あなたのランで登場する敵グループを、2つ（ソロシミュレーション）または3つ（チームシミュレーション）選んでください。',
    'setup.bansSay': '制限する陣営を選択してください。ラン中にここへ戻ることもできます —「{setup}」ボタンでこのステップを再度開けます。',
    'setup.strategySay': '使用する戦略を選択してください。',
  },
  ko: {
    'setup.poolsSay': '런에 등장하는 적 그룹을 2개(솔로 시뮬레이션) 또는 3개(팀 시뮬레이션) 선택하세요.',
    'setup.bansSay': '제한할 진영을 선택하세요. 런 도중에도 다시 돌아올 수 있습니다 — {setup} 버튼을 누르면 이 단계가 다시 열립니다.',
    'setup.strategySay': '사용할 전략을 선택하세요.',
  },
  zh: {
    'setup.poolsSay': '选择你本局中会出现的 2 个（单人模拟）或 3 个（组队模拟）敌人分组。',
    'setup.bansSay': '选择要限制的阵营。你可以在游戏过程中随时回到这里 —— 点击 {setup} 按钮即可重新打开此步骤。',
    'setup.strategySay': '选择你正在使用的策略。',
  },
  id: {
    'setup.poolsSay': 'Pilih 2 (simulasi solo) atau 3 (simulasi tim) kelompok musuh yang muncul dalam run kamu.',
    'setup.bansSay': 'Pilih aliansi yang dibatasi. Kamu bisa kembali ke sini selama run berlangsung — tombol {setup} akan membuka langkah ini lagi.',
    'setup.strategySay': 'Pilih strategi yang kamu gunakan.',
  },
  ms: {
    'setup.poolsSay': 'Pilih 2 (simulasi solo) atau 3 (simulasi berpasukan) kumpulan musuh yang muncul dalam larian anda.',
    'setup.bansSay': 'Pilih gabungan yang dihadkan. Anda boleh kembali ke sini semasa larian — butang {setup} akan membuka semula langkah ini.',
    'setup.strategySay': 'Pilih strategi yang anda gunakan.',
  },
  vi: {
    'setup.poolsSay': 'Chọn 2 (mô phỏng solo) hoặc 3 (mô phỏng đội) nhóm kẻ địch xuất hiện trong lượt chơi của bạn.',
    'setup.bansSay': 'Chọn các liên minh bị hạn chế. Bạn có thể quay lại đây trong lượt chơi — nút {setup} sẽ mở lại bước này.',
    'setup.strategySay': 'Chọn chiến lược bạn đang sử dụng.',
  },
  pt: {
    'setup.poolsSay': 'Selecione os 2 (simulação solo) ou 3 (simulação em equipe) grupos de inimigos que aparecem na sua run.',
    'setup.bansSay': 'Selecione as alianças restritas. Você pode voltar aqui durante a run — o botão {setup} reabre esta etapa.',
    'setup.strategySay': 'Selecione a estratégia que você está usando.',
  },
};


/**
 * Every visible button label this screen has, outside the tip system --
 * Setup, New Player, Reset, Collapse, the tip controls, the standing
 * preferences, Owned, Recommended/Filler, Return, the run-start button, the
 * Guide toggle, and the onboarding hint's own dismiss button. Tooltips and
 * aria-labels are not covered here -- this is the text actually printed on
 * each button, which is what a reader without English sees first.
 */
const BUTTON_TRANSLATIONS: Record<string, Record<string, string>> = {
  ru: {
    'button.setup': 'Настройка', 'button.newPlayer': 'Новичок', 'button.reset': 'Сброс', 'button.resetSure': 'Точно? Сбросить всё',
    'button.collapse': 'Свернуть', 'button.showTip': 'Показать совет', 'button.tips': 'Советы', 'button.icons': 'Значки',
    'button.descriptions': 'Описания', 'button.owned': 'В наличии', 'button.recommended': 'Рекомендовано', 'button.filler': 'Заполнение',
    'button.return': 'Назад', 'button.backToRun': 'К забегу', 'button.startRun': 'Начать забег', 'button.guide': 'Гайд', 'button.gotIt': 'Понятно',
  },
  fr: {
    'button.setup': 'Configuration', 'button.newPlayer': 'Nouveau joueur', 'button.reset': 'Réinitialiser', 'button.resetSure': 'Sûr\u00a0? Tout réinitialiser',
    'button.collapse': 'Réduire', 'button.showTip': 'Afficher le conseil', 'button.tips': 'Conseils', 'button.icons': 'Icônes',
    'button.descriptions': 'Descriptions', 'button.owned': 'Possédés', 'button.recommended': 'Recommandé', 'button.filler': 'Complément',
    'button.return': 'Retour', 'button.backToRun': 'Retour à la partie', 'button.startRun': 'Démarrer', 'button.guide': 'Guide', 'button.gotIt': 'Compris',
  },
  de: {
    'button.setup': 'Setup', 'button.newPlayer': 'Neuling', 'button.reset': 'Zurücksetzen', 'button.resetSure': 'Sicher? Alles zurücksetzen',
    'button.collapse': 'Einklappen', 'button.showTip': 'Tipp anzeigen', 'button.tips': 'Tipps', 'button.icons': 'Symbole',
    'button.descriptions': 'Beschreibungen', 'button.owned': 'Besitzt', 'button.recommended': 'Empfohlen', 'button.filler': 'Füllmaterial',
    'button.return': 'Zurück', 'button.backToRun': 'Zurück zum Lauf', 'button.startRun': 'Lauf starten', 'button.guide': 'Anleitung', 'button.gotIt': 'Verstanden',
  },
  es: {
    'button.setup': 'Configuración', 'button.newPlayer': 'Nuevo jugador', 'button.reset': 'Reiniciar', 'button.resetSure': '¿Seguro? Reiniciar todo',
    'button.collapse': 'Contraer', 'button.showTip': 'Mostrar consejo', 'button.tips': 'Consejos', 'button.icons': 'Iconos',
    'button.descriptions': 'Descripciones', 'button.owned': 'En posesión', 'button.recommended': 'Recomendado', 'button.filler': 'Relleno',
    'button.return': 'Volver', 'button.backToRun': 'Volver a la partida', 'button.startRun': 'Iniciar partida', 'button.guide': 'Guía', 'button.gotIt': 'Entendido',
  },
  th: {
    'button.setup': 'ตั้งค่า', 'button.newPlayer': 'ผู้เล่นใหม่', 'button.reset': 'รีเซ็ต', 'button.resetSure': 'แน่ใจไหม? รีเซ็ตทั้งหมด',
    'button.collapse': 'ย่อ', 'button.showTip': 'แสดงเคล็ดลับ', 'button.tips': 'เคล็ดลับ', 'button.icons': 'ไอคอน',
    'button.descriptions': 'คำอธิบาย', 'button.owned': 'ที่มีอยู่', 'button.recommended': 'แนะนำ', 'button.filler': 'เสริม',
    'button.return': 'กลับ', 'button.backToRun': 'กลับสู่รอบ', 'button.startRun': 'เริ่มรอบ', 'button.guide': 'คู่มือ', 'button.gotIt': 'เข้าใจแล้ว',
  },
  ja: {
    'button.setup': 'セットアップ', 'button.newPlayer': '初心者向け', 'button.reset': 'リセット', 'button.resetSure': '本当にすべてリセットしますか？',
    'button.collapse': '折りたたむ', 'button.showTip': 'ヒントを表示', 'button.tips': 'ヒント', 'button.icons': 'アイコン',
    'button.descriptions': '説明', 'button.owned': '所持', 'button.recommended': 'おすすめ', 'button.filler': '補充',
    'button.return': '戻る', 'button.backToRun': 'ランに戻る', 'button.startRun': 'ラン開始', 'button.guide': 'ガイド', 'button.gotIt': '了解',
  },
  ko: {
    'button.setup': '설정', 'button.newPlayer': '초보자', 'button.reset': '초기화', 'button.resetSure': '확실합니까? 모두 초기화',
    'button.collapse': '접기', 'button.showTip': '팁 보기', 'button.tips': '팁', 'button.icons': '아이콘',
    'button.descriptions': '설명', 'button.owned': '보유', 'button.recommended': '추천', 'button.filler': '보충',
    'button.return': '뒤로', 'button.backToRun': '런으로 돌아가기', 'button.startRun': '런 시작', 'button.guide': '가이드', 'button.gotIt': '확인',
  },
  zh: {
    'button.setup': '设置', 'button.newPlayer': '新手', 'button.reset': '重置', 'button.resetSure': '确定吗？全部重置',
    'button.collapse': '收起', 'button.showTip': '显示提示', 'button.tips': '提示', 'button.icons': '图标',
    'button.descriptions': '描述', 'button.owned': '已拥有', 'button.recommended': '推荐', 'button.filler': '补充',
    'button.return': '返回', 'button.backToRun': '返回本局', 'button.startRun': '开始本局', 'button.guide': '指南', 'button.gotIt': '知道了',
  },
  id: {
    'button.setup': 'Pengaturan', 'button.newPlayer': 'Pemain Baru', 'button.reset': 'Atur Ulang', 'button.resetSure': 'Yakin? Atur ulang semua',
    'button.collapse': 'Ciutkan', 'button.showTip': 'Tampilkan tip', 'button.tips': 'Tip', 'button.icons': 'Ikon',
    'button.descriptions': 'Deskripsi', 'button.owned': 'Dimiliki', 'button.recommended': 'Direkomendasikan', 'button.filler': 'Pengisi',
    'button.return': 'Kembali', 'button.backToRun': 'Kembali ke run', 'button.startRun': 'Mulai run', 'button.guide': 'Panduan', 'button.gotIt': 'Mengerti',
  },
  ms: {
    'button.setup': 'Persediaan', 'button.newPlayer': 'Pemain Baharu', 'button.reset': 'Set Semula', 'button.resetSure': 'Pasti? Set semula semua',
    'button.collapse': 'Kuncupkan', 'button.showTip': 'Tunjuk petua', 'button.tips': 'Petua', 'button.icons': 'Ikon',
    'button.descriptions': 'Penerangan', 'button.owned': 'Dimiliki', 'button.recommended': 'Disyorkan', 'button.filler': 'Pengisi',
    'button.return': 'Kembali', 'button.backToRun': 'Kembali ke larian', 'button.startRun': 'Mula larian', 'button.guide': 'Panduan', 'button.gotIt': 'Faham',
  },
  vi: {
    'button.setup': 'Thiết lập', 'button.newPlayer': 'Người mới', 'button.reset': 'Đặt lại', 'button.resetSure': 'Chắc chắn? Đặt lại tất cả',
    'button.collapse': 'Thu gọn', 'button.showTip': 'Hiện mẹo', 'button.tips': 'Mẹo', 'button.icons': 'Biểu tượng',
    'button.descriptions': 'Mô tả', 'button.owned': 'Đã sở hữu', 'button.recommended': 'Đề xuất', 'button.filler': 'Bổ sung',
    'button.return': 'Quay lại', 'button.backToRun': 'Quay lại lượt chơi', 'button.startRun': 'Bắt đầu lượt chơi', 'button.guide': 'Hướng dẫn', 'button.gotIt': 'Đã hiểu',
  },
  pt: {
    'button.setup': 'Configuração', 'button.newPlayer': 'Novo Jogador', 'button.reset': 'Redefinir', 'button.resetSure': 'Tem certeza? Redefinir tudo',
    'button.collapse': 'Recolher', 'button.showTip': 'Mostrar dica', 'button.tips': 'Dicas', 'button.icons': 'Ícones',
    'button.descriptions': 'Descrições', 'button.owned': 'Possuídos', 'button.recommended': 'Recomendado', 'button.filler': 'Complemento',
    'button.return': 'Voltar', 'button.backToRun': 'Voltar à run', 'button.startRun': 'Iniciar run', 'button.guide': 'Guia', 'button.gotIt': 'Entendi',
  },
};

const TABLES = [TIP_TRANSLATIONS, SETUP_TRANSLATIONS, BUTTON_TRANSLATIONS];

/** A message in one of the picker's languages, or undefined where its tables have none. */
export function pickerText(language: string, key: string): string | undefined {
  for (const table of TABLES) {
    const found = table[language]?.[key];
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The picker's language for a site language: the same language where the picker has it. */
export function pickerLanguage(siteLanguage: string): string {
  const code = siteLanguage === 'zh-CN' ? 'zh' : siteLanguage;
  return LANGUAGES.some((l) => l.code === code) ? code : 'en';
}
