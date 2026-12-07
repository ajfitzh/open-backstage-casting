/**
 * Built-in public-domain MusicXML scores bundled directly into the server
 * output so `/api/shows/[slug]/music/[assetId]` never 404s in standalone
 * Docker or serverless environments when `src/data/scripts/music/*.template.musicxml`
 * is not traced onto the container filesystem.
 */
export const THREE_JOLLY_PIGEONS_PUBLIC_DOMAIN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN"
  "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)</work-title>
  </work>
  <identification>
    <creator type="composer">Traditional / She Stoops to Conquer</creator>
  </identification>
  <part-list>
    <score-part id="P1">
      <part-name>Tony Lumpkin</part-name>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction placement="above">
        <direction-type>
          <metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome>
        </direction-type>
        <sound tempo="120"/>
      </direction>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>Let</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>school</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>middle</syllabic><text>mas</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>ters</text></lyric></note>
    </measure>
    <measure number="2">
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>puz</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>zle</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>their</text></lyric></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>brain,</text></lyric></note>
    </measure>
    <measure number="3">
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>With</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>gram</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>mar</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>and</text></lyric></note>
    </measure>
    <measure number="4">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>half</type><lyric number="1"><syllabic>begin</syllabic><text>non</text></lyric></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>half</type><lyric number="1"><syllabic>end</syllabic><text>sense!</text></lyric></note>
    </measure>
    <measure number="5">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>To</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
    </measure>
    <measure number="6">
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>6</duration><type>half</type><dot/><lyric number="1"><syllabic>end</syllabic><text>roll!</text></lyric></note>
    </measure>
    <measure number="7">
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>To</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
    </measure>
    <measure number="8">
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>6</duration><type>half</type><dot/><lyric number="1"><syllabic>end</syllabic><text>roll!</text></lyric></note>
    </measure>
  </part>
</score-partwise>
`;

export const PUBLIC_DOMAIN_MUSICXML_ASSETS: Readonly<Record<string, string>> = {
  "three-jolly-pigeons": THREE_JOLLY_PIGEONS_PUBLIC_DOMAIN_XML,
};
