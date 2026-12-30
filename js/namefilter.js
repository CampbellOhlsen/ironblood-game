/* ============================================================
   IRONBLOOD — player name filter (blocked words)
   ------------------------------------------------------------
   THIS IS THE ONE FILE TO EDIT to change which names are refused.

   - BLOCKED_WORDS: lower-case words that a name may not contain.
   - ALLOWED_WORDS: normal words that happen to contain a blocked
     fragment (for example "Cassandra" contains "ass"). They are
     removed from the name before the blocked list is checked.

   Matching ignores capital letters, accents, spaces and punctuation,
   repeated letters, common look-alike letters from other alphabets
   (for example Cyrillic "а" or Greek "α") and common number/symbol
   swaps (0=o, 1=i or l, 3=e, 4=a, 5=s, 6=g, 7=t, 8=b, 9=g, @=a,
   $=s, !=i, |=i or l, +=t, (=c). So spaced, stretched and swapped
   versions of a blocked word are refused too.

   The game only calls IBNameFilter.isAllowed(name). The list is never
   shown in the game and no blocked word is put in a message.
   ============================================================ */
(function () {
  'use strict';

  var BLOCKED_WORDS = [
    // English profanity and crude words
    'ass', 'arse', 'arsehole', 'asshole', 'asshat', 'asswipe', 'ahole',
    'bastard', 'bastards', 'bitch', 'bitches', 'bollocks', 'bollox', 'bugger',
    'bullshit', 'cock', 'cocks', 'crap', 'cunt', 'cunts', 'kunt',
    'dick', 'dicks', 'dickhead', 'dildo', 'douche', 'douchebag',
    'fuck', 'fucks', 'fucked', 'fucker', 'fuckers', 'fucking', 'motherfuck', 'motherfucker',
    'fck', 'fcuk', 'fuk', 'fuq', 'phuck', 'fux', 'fuxk', 'fking', 'fkn', 'fock',
    'shit', 'shits', 'shitty', 'shite', 'shyt', 'sht', 'shat',
    'btch', 'bch',
    'prick', 'pricks', 'pussy', 'pussies', 'puss',
    'twat', 'twats', 'wank', 'wanker', 'wanks', 'tosser',
    'whore', 'whores', 'slut', 'sluts', 'slag',
    'piss', 'pissed',
    'cnt', 'dck',
    'boob', 'boobs', 'booby', 'tits', 'tit', 'titties', 'nipple', 'nipples',
    'penis', 'vagina', 'vulva', 'clitoris',
    'horny', 'sexy', 'sex', 'orgasm', 'orgy', 'porn', 'porno',
    'rape', 'raped', 'rapes', 'raping', 'rapist', 'rapists',
    'pedo', 'paedo', 'pedophile', 'paedophile',
    'incest', 'molest', 'molester', 'hentai', 'jizz', 'prostitute',
    'nazi', 'nazis', 'hitler', 'swastika', 'kkk', 'racist', 'racists', 'racism',
    'retard', 'retards', 'retarded', 'spastic', 'spaz', 'midget', 'cripple',
    'stfu',
    // Slurs
    'nigger', 'niggers', 'nigga', 'niggas', 'niglet', 'nignog', 'ngger',
    'faggot', 'faggots', 'fag', 'fags',
    'dyke', 'tranny', 'trannies', 'shemale',
    'kike', 'kikes', 'spic', 'spics', 'chink', 'chinks', 'gook', 'gooks',
    'wetback', 'beaner', 'raghead', 'towelhead', 'coon', 'coons',
    // Rude words in a few other common languages
    'merde', 'putain', 'connard', 'scheisse', 'mierda', 'cazzo', 'culo',
    'pendejo', 'cabron', 'kurwa', 'blyat', 'pizda'
  ];

  // Normal words that contain a blocked fragment. Lower-case plain letters only.
  var ALLOWED_WORDS = [
    // ...ass...
    'assassin', 'assassins', 'cassandra', 'cassius', 'cassidy', 'cassie', 'cassian', 'cass',
    'kassandra', 'grass', 'grassy', 'class', 'classic', 'classy', 'bass', 'bassist', 'brass',
    'pass', 'passion', 'compass', 'mass', 'massive', 'hassan', 'lass', 'lassie', 'sassy',
    'bassam', 'bassem', 'nasser', 'nassar', 'yasser', 'yassir', 'yassin', 'qassem', 'kassem',
    'massoud', 'massimo', 'massimiliano', 'tassos', 'assam',
    // ...cock...
    'hancock', 'peacock', 'woodcock', 'cockburn', 'cockayne', 'cockcroft', 'cocker',
    'hitchcock', 'babcock', 'cockrell',
    // ...dick...
    'dickens', 'dickinson', 'dickson',
    // ...tit...
    'titus', 'titian', 'titania', 'titan', 'titans', 'titanic', 'tito', 'titos', 'titov',
    'titova', 'titi', 'titik', 'titin',
    // ...anus...
    'janus', 'anushka', 'anush', 'anuska', 'anusuya', 'anusorn',
    // ...arse...
    'arsen', 'arseni', 'arsene', 'arseniy', 'arseny', 'arsenio',
    // ...sex...
    'essex', 'sussex', 'middlesex', 'sexton', 'sextus',
    // ...spic..., ...dyke..., ...fag..., ...cum...
    'spicer', 'vandyke', 'dykes', 'fagan', 'fagin',
    'cumberbatch', 'cumberland', 'cumming', 'cummings', 'cumbria', 'cumhur', 'cumali',
    // ...fuk... (names such as Fukuda and Fukushima)
    'fuka', 'fuke', 'fuki', 'fuko', 'fuku',
    // ...shit... (names such as Shital)
    'shital', 'shitala', 'shitan',
    // ...nazi... (names such as Nazir and Nazim)
    'nazir', 'nazira', 'nazim', 'nazima', 'nazia', 'nazih',
    // ...piss..., ...tit..., ...coon..., ...azz...
    'pissarro', 'raccoon', 'tycoon', 'cocoon', 'jazz', 'jazzy', 'focke'
  ];

  // Character swaps that fold back to plain Latin letters.
  var CHAR_MAP = {
    '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g',
    '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't', '(': 'c', '\u20ac': 'e', '\u00a3': 'l',
    // look-alike letters from other alphabets
    '\u0430': 'a', '\u0432': 'b', '\u0435': 'e', '\u0451': 'e', '\u043a': 'k', '\u043c': 'm',
    '\u043d': 'h', '\u043e': 'o', '\u0440': 'p', '\u0441': 'c', '\u0442': 't', '\u0443': 'y',
    '\u0445': 'x', '\u0456': 'i', '\u0457': 'i', '\u0454': 'e', '\u0455': 's', '\u0501': 'd',
    '\u0458': 'j', '\u0459': 'l', '\u045a': 'n', '\u045b': 'c', '\u045f': 'u', '\u049b': 'k',
    '\u04cf': 'l',
    '\u03b1': 'a', '\u03b2': 'b', '\u03b5': 'e', '\u03b7': 'n', '\u03b9': 'i', '\u03ba': 'k',
    '\u03bc': 'm', '\u03bd': 'v', '\u03bf': 'o', '\u03c1': 'p', '\u03c4': 't', '\u03c5': 'u',
    '\u03c7': 'x', '\u03c9': 'w',
    '\u00f0': 'd', '\u00f8': 'o', '\u00e6': 'ae', '\u00df': 'ss', '\u00fe': 'th',
    '\u0142': 'l', '\u0111': 'd', '\u0127': 'h', '\u0131': 'i'
  };

  function cleanWord(w) {
    return String(w == null ? '' : w).toLowerCase().replace(/[^a-z]/g, '');
  }
  function uniqueWords(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      var w = cleanWord(list[i]);
      if (!w || seen[w]) continue;
      seen[w] = 1;
      out.push(w);
    }
    return out;
  }
  function escapeRe(w) {
    return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  var BLOCKED = uniqueWords(BLOCKED_WORDS);
  var ALLOWED = uniqueWords(ALLOWED_WORDS).sort(function (a, b) { return b.length - a.length; });
  // Each blocked word is matched as letters that may repeat ("fuck" also
  // matches "fuuuck", "ass" does not match the "as" in "Astrid").
  var BLOCKED_PATTERNS = [];
  for (var bi = 0; bi < BLOCKED.length; bi++) {
    var w = BLOCKED[bi];
    var body = escapeRe(w).split('').map(function (ch) { return ch + '+'; }).join('');
    BLOCKED_PATTERNS.push({ len: w.length, re: new RegExp(body, 'g') });
  }

  // Fold a name to plain lower-case a-z letters. Spaces, punctuation, symbols
  // and accents are dropped. oneIsL swaps the digit 1 and "|" to "l" instead
  // of "i", so both readings of a typed 1 are checked.
  function fold(raw, oneIsL) {
    var s = String(raw == null ? '' : raw);
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* old browser */ }
    s = s.toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (oneIsL && (ch === '1' || ch === '|')) out += 'l';
      else if (Object.prototype.hasOwnProperty.call(CHAR_MAP, ch)) out += CHAR_MAP[ch];
      else out += ch;
    }
    return out.replace(/[^a-z]/g, '');
  }

  function stripAllowed(s) {
    for (var i = 0; i < ALLOWED.length; i++) {
      var a = ALLOWED[i];
      if (s.indexOf(a) !== -1) s = s.split(a).join('');
    }
    return s;
  }

  function hitsBlocked(s) {
    for (var i = 0; i < BLOCKED_PATTERNS.length; i++) {
      var p = BLOCKED_PATTERNS[i], m;
      p.re.lastIndex = 0;
      while ((m = p.re.exec(s))) {
        // A match shorter than the blocked word (for example "as" inside
        // "Astrid") does not count; stretched letters ("fuuuck") do.
        if (m[0].length >= p.len) return true;
        if (m.index === p.re.lastIndex) p.re.lastIndex++;
      }
    }
    return false;
  }

  function isAllowed(raw) {
    if (raw == null) return true;
    // Displayed names are at most 14 characters; cap hostile wire input so
    // regex passes stay cheap.
    var text = String(raw);
    if (text.length > 256) text = text.slice(0, 256);
    var plain = fold(text, false);
    var alt = fold(text, true);
    var variants = [plain, alt];
    for (var v = 0; v < variants.length; v++) {
      var name = stripAllowed(variants[v]);
      if (name && hitsBlocked(name)) return false;
    }
    return true;
  }

  // Only the check is exposed; the word lists stay inside this file.
  window.IBNameFilter = { isAllowed: isAllowed };
})();
