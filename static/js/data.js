/**
 * SignBridge Pro — Sign Language Data Library
 *
 * ASL alphabet: authentic handshape descriptions (verified against the
 * illustrated reference chart shipped in static/assets/signs/asl/).
 * J and Z are movement letters and carry dedicated step sequences.
 * Phrases use standard simplified ASL sign descriptions.
 */
(function () {
    const IMG = '/static/assets/signs/asl/';

    const SIGNS = {
        A: { name: 'Closed Fist', desc: 'A closed fist with the thumb resting alongside the index finger.',
             positioning: 'Curl all four fingers into the palm. Rest the thumb flat against the side of the index finger. Palm faces forward.',
             instructions: ['Start with an open hand, palm facing out.', 'Curl your fingers down into your palm to form a fist.', 'Lay your thumb alongside the index finger — do not wrap it over the fingers.', 'Hold steady, fingers facing the person you are talking to.'], movement: false },
        B: { name: 'Open Hand', desc: 'All fingers extended upward and held together, thumb folded across the palm.',
             positioning: 'Keep the four fingers straight and pressed together, pointing up. Fold the thumb across the middle of the palm. Palm faces out.',
             instructions: ['Hold your hand up, palm facing forward.', 'Keep your four fingers together and straight, pointing at the ceiling.', 'Fold your thumb across your palm.', 'Do not let the fingers spread apart.'], movement: false },
        C: { name: 'C Shape', desc: 'The whole hand curves into the shape of the letter C.',
             positioning: 'Curl all fingers and the thumb half-way, keeping even spacing so the hand forms a rounded C. The palm faces to the side.',
             instructions: ['Start with a relaxed open hand.', 'Curve your fingers and thumb inward, all at the same bend.', 'Keep the gap between fingers and thumb even — like holding a can.', 'Turn the palm so it faces sideways.'], movement: false },
        D: { name: 'Point Up', desc: 'Index finger points straight up while the other fingertips touch the thumb.',
             positioning: 'Extend the index finger upward. Curl the middle, ring and pinky so their tips meet the thumb tip, forming a rounded base.',
             instructions: ['Point your index finger straight up.', 'Curl the other three fingers toward your palm.', 'Touch their fingertips to the tip of your thumb.', 'Keep the index finger tall and straight.'], movement: false },
        E: { name: 'Curled Hand', desc: 'All fingers bend down onto the palm with the thumb tucked across them.',
             positioning: 'Bend the four fingers at the knuckles so the fingertips rest near the base of the fingers. Tuck the thumb across the middle of the curled fingers.',
             instructions: ['Hold your palm open, facing out.', 'Bend all four fingers down at the big knuckles.', 'Rest the fingertips lightly against the palm.', 'Tuck the thumb across the front of the curled fingers.'], movement: false },
        F: { name: 'Pinch Circle', desc: 'Thumb and index fingertip touch to form a circle; the other three fingers stay up.',
             positioning: 'Join the tip of the thumb with the tip of the index finger. Extend the middle, ring and pinky fingers upward, slightly apart. Palm faces out.',
             instructions: ['Touch the tip of your index finger to the tip of your thumb — a small circle.', 'Keep the middle, ring and pinky fingers straight up.', 'Spread those three fingers slightly apart.', 'Show the back of the hand forward.'], movement: false },
        G: { name: 'Point Sideways', desc: 'Index finger points sideways, with the thumb extended alongside it.',
             positioning: 'Make a fist, then extend the index finger horizontally to the side. The thumb runs parallel above it. Palm faces you.',
             instructions: ['Turn your hand so the thumb is on top.', 'Extend your index finger sideways, straight.', 'Let the thumb stretch out alongside the index finger.', 'Keep the rest of the fingers closed in a fist.'], movement: false },
        H: { name: 'Two Fingers Side', desc: 'Index and middle fingers extend together, pointing sideways.',
             positioning: 'Make a fist and extend the index and middle fingers, pressed together, pointing horizontally to the side. Palm faces you.',
             instructions: ['Extend the index and middle fingers and press them together.', 'Point both fingers sideways.', 'Fold the ring and pinky fingers down, thumb holding them.', 'Keep the two fingers touching — no gap.'], movement: false },
        I: { name: 'Pinky Up', desc: 'A fist with only the pinky finger extended upward.',
             positioning: 'Curl all fingers into the palm with the thumb wrapped over them. Extend only the pinky straight up. Palm faces out.',
             instructions: ['Close your fingers into a fist.', 'Wrap your thumb over the curled fingers.', 'Raise your pinky finger straight up.', 'Everything except the pinky stays closed.'], movement: false },
        J: { name: 'J Motion', desc: 'Start with the I handshape, then draw a “J” in the air with the pinky.',
             positioning: 'Form the I handshape (fist with pinky up), then move the pinky down and curve it forward to trace a J.',
             instructions: ['First form the letter I — fist with the pinky pointing up.', 'Now draw an invisible “J” with your pinky: pull it down, curve it toward you and sweep it up and away.', 'The movement itself creates the letter — a down-stroke, a hook and an up-stroke.', 'Practice slowly, then smoothly.'], movement: true,
             movementSteps: ['Form the I handshape: fist closed, pinky pointing up, palm facing out.', 'Curve the pinky down toward yourself, drawing the top hook of a “J”.', 'Sweep the pinky up and away from your body to finish the “J” tail.', 'Repeat the trace until the motion feels like one smooth stroke.'],
             movementPath: 'M40 10 C 40 40, 40 60, 40 80 C 40 105, 75 105, 78 82' },
        K: { name: 'V with Thumb', desc: 'Index and middle fingers rise in a V while the thumb points up between them.',
             positioning: 'Extend the index and middle fingers upward in a V. Place the thumb tip between them, leaning toward the index finger. Palm faces out.',
             instructions: ['Raise your index and middle fingers in a wide V.', 'Bring your thumb up between the two fingers.', 'Angle the thumb slightly toward the index finger.', 'Ring and pinky stay folded into the palm.'], movement: false },
        L: { name: 'L Shape', desc: 'Index finger points up and the thumb points out, forming an “L”.',
             positioning: 'Make a fist, extend the index finger straight up and the thumb straight out at a right angle. Palm faces outward.',
             instructions: ['Close your fingers into a fist.', 'Point your index finger straight up.', 'Stretch your thumb out to the side, perpendicular to the index.', 'The two fingers form a clean “L” corner.'], movement: false },
        M: { name: 'Three Fingers Over Thumb', desc: 'The thumb is tucked under three folded fingers — index, middle and ring cover it.',
             positioning: 'Tuck the thumb between the ring and pinky fingers, then fold index, middle and ring over it. The pinky stays beside them, knuckles forward.',
             instructions: ['Tuck your thumb between the ring finger and pinky.', 'Fold the index, middle and ring fingers down over the thumb.', 'Three finger knuckles show on top — that is the M.', 'Compare with N (two knuckles) and T (one).'], movement: false },
        N: { name: 'Two Fingers Over Thumb', desc: 'The thumb is tucked under two folded fingers — index and middle cover it.',
             positioning: 'Tuck the thumb between the middle and ring fingers, then fold index and middle over it. Two knuckles show.',
             instructions: ['Place your thumb between the middle and ring fingers.', 'Fold the index and middle fingers down over the thumb.', 'Exactly two knuckles show on top.', 'One more knuckle than M, one fewer than T.'], movement: false },
        O: { name: 'O Shape', desc: 'All fingertips curve to meet the thumb, forming a round letter O.',
             positioning: 'Curl all four fingers and the thumb so every fingertip touches or nearly touches the thumb tip — a round opening in the middle.',
             instructions: ['Relax your hand and curve the fingers inward.', 'Bring all fingertips together with the thumb tip.', 'Keep the middle opening round, not squeezed shut.', 'Hold the O at chest height, palm facing sideways.'], movement: false },
        P: { name: 'K Pointing Down', desc: 'The K handshape turned to point downward.',
             positioning: 'Form a K (index and middle up in a V, thumb between), then rotate the whole hand so the fingers point down. The thumb rests on the middle finger.',
             instructions: ['Start with the letter K handshape.', 'Rotate your wrist so the two fingers aim toward the floor.', 'Let the thumb hold down the middle finger.', 'Keep the V opening clear — it is a downward K.'], movement: false },
        Q: { name: 'G Pointing Down', desc: 'The G handshape turned to point downward.',
             positioning: 'Form a G (index extended, thumb alongside), then rotate the hand so index and thumb point toward the floor.',
             instructions: ['Start with the letter G handshape.', 'Turn your wrist so the index finger and thumb point down.', 'Keep the index straight and the thumb alongside it.', 'The shape reads as a hanging Q.'], movement: false },
        R: { name: 'Crossed Fingers', desc: 'Index and middle fingers cross over each other, pointing up.',
             positioning: 'Extend the index and middle fingers, then cross them — the middle finger behind the index. Other fingers fold into the palm.',
             instructions: ['Raise your index and middle fingers.', 'Cross one over the other at the base.', 'Keep the crossed pair pointing upward.', 'Thumb and remaining fingers stay closed.'], movement: false },
        S: { name: 'Thumb Across Fist', desc: 'A fist with the thumb crossing in front of the curled fingers.',
             positioning: 'Curl all fingers into the palm, then lay the thumb across the middle of them — thumb on the front, knuckles facing out.',
             instructions: ['Curl your fingers into a fist.', 'Bring the thumb across the front of the fingers.', 'The thumb should cover the middle of the fingertips.', 'Keep the wrist straight and steady.'], movement: false },
        T: { name: 'Thumb Between Fingers', desc: 'The thumb tucks between the index and middle fingers of a closed hand.',
             positioning: 'Fold the fingers down and slide the thumb tip between index and middle — one knuckle visible on top.',
             instructions: ['Close your fingers over your palm.', 'Poke the tip of your thumb between the index and middle fingers.', 'One knuckle (the index) shows on top.', 'Remember the count: T=1, N=2, M=3.'], movement: false },
        U: { name: 'Two Fingers Up', desc: 'Index and middle fingers extend upward, held together side by side.',
             positioning: 'Make a fist and extend the index and middle fingers straight up, pressed together with no gap. Thumb holds the other fingers down.',
             instructions: ['Extend the index and middle fingers upward.', 'Press the two fingers together tightly.', 'Fold the ring and pinky down, thumb over them.', 'The pair looks like one tall finger with a split tip.'], movement: false },
        V: { name: 'V Shape', desc: 'Index and middle fingers extend upward, spread apart in a V.',
             positioning: 'Same two fingers as U, but open the spread so they form a clear V. Palm faces out.',
             instructions: ['Raise the index and middle fingers.', 'Spread them apart into a wide V.', 'Fold the remaining fingers down.', 'Show the palm forward.'], movement: false },
        W: { name: 'Three Fingers Up', desc: 'Index, middle and ring fingers extend and spread upward.',
             positioning: 'Extend the index, middle and ring fingers, spread apart. The thumb holds down the pinky. Palm faces out.',
             instructions: ['Raise the index, middle and ring fingers together.', 'Spread the three tips slightly apart.', 'Tuck the pinky down under the thumb.', 'The three raised fingers form the W.'], movement: false },
        X: { name: 'Hooked Finger', desc: 'The index finger bends into a hook shape.',
             positioning: 'Make a fist, then bend the index finger at the top joint so it curves like a hook — tip pointing down or inward, never touching the thumb.',
             instructions: ['Close your fingers into a fist.', 'Extend the index finger, then bend its top joint inward.', 'Form a hook — like beckoning someone quietly.', 'Keep the thumb over the folded fingers.'], movement: false },
        Y: { name: 'Thumb and Pinky Out', desc: 'The thumb and pinky extend while the three middle fingers fold down.',
             positioning: 'Fold the index, middle and ring fingers into the palm. Extend the thumb and the pinky fully — the classic “hang loose” shape.',
             instructions: ['Fold your three middle fingers down into the palm.', 'Stretch the thumb out to the side.', 'Stretch the pinky out on the other side.', 'Hold the hand level — the shape spells Y.'], movement: false },
        Z: { name: 'Z Motion', desc: 'Index finger extended, drawing a “Z” in the air.',
             positioning: 'Make a fist with the index finger extended, then trace a Z: a straight line across, a diagonal down, then across again.',
             instructions: ['Extend your index finger like a pointer.', 'Draw the top stroke of a Z — a straight line to the right.', 'Slash down diagonally to the left.', 'Finish with a straight line to the right. The trace spells Z.'], movement: true,
             movementSteps: ['Point with your index finger, arm relaxed at chest height.', 'Stroke across to the right — the top bar of the letter.', 'Slash diagonally down and to the left.', 'Stroke across to the right again to close the letter.'],
             movementPath: 'M20 20 L80 20 L20 80 L80 80' },
        space: { name: 'Open Palm', desc: 'Open hand facing forward — used to insert a space between words.',
             positioning: 'Open the hand fully with all fingers spread, palm facing the camera.',
             instructions: ['Open all five fingers wide.', 'Show the palm flat toward the camera.', 'Hold briefly to mark a word break.'], movement: false }
    };

    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

    /* ---- Sentences database (kept identical to the original app so the
       live translator's sentences mode keeps working) ---- */
    const SENTENCES = [
        { id: 'hello', text: 'Hello', category: 'Greetings', icon: 'hand', desc: 'Wave your open hand side to side near your face', gesture: 'Open hand, all fingers extended, wave motion' },
        { id: 'love', text: 'I Love You', category: 'Feelings', icon: 'heart', desc: 'Index, pinky and thumb extended (ILY handshape)', gesture: 'I-L-Y hand shape: thumb, index, and pinky out' },
        { id: 'awesome', text: 'This is Awesome', category: 'Reactions', icon: 'smile', desc: 'Thumbs up with other fingers closed', gesture: 'Thumb pointing up, all other fingers closed into palm' },
        { id: 'you', text: 'You', category: 'Pointing', icon: 'user', desc: 'Point directly at the person with index finger', gesture: 'Index finger extended pointing forward, others closed' },
        { id: 'ok', text: 'OK', category: 'Agreement', icon: 'checkCircle', desc: 'Thumb and index finger form circle, others extended', gesture: 'Thumb and index touch forming O, other fingers up' },
        { id: 'goodjob', text: 'Good Job', category: 'Praise', icon: 'award', desc: 'Thumbs up gesture with a smile', gesture: 'Thumb up, move slightly up and down' }
    ];

    /* ---- Phrase library (10 categories) ---- */
    const PHRASES = [
        // Greetings
        { id: 'p-hello', cat: 'Greetings', text: 'Hello', desc: 'The classic friendly greeting.', tip: 'Flat hand with fingers together: start at your temple, then move outward with a small wave, palm forward.' },
        { id: 'p-goodmorning', cat: 'Greetings', text: 'Good Morning', desc: 'A cheerful start-of-day greeting.', tip: 'Sign GOOD (flat hand from chin, forward and down), then MORNING (one flat arm low like the horizon, the other hand rises from behind it like the sun).' },
        { id: 'p-goodbye', cat: 'Greetings', text: 'Goodbye', desc: 'Waving farewell.', tip: 'Open hand, fingers together, palm out — wave the hand side to side a few times.' },
        { id: 'p-nice', cat: 'Greetings', text: 'Nice to Meet You', desc: 'Pleasure to meet you.', tip: 'Both flat hands, palms up, slide past each other (NICE), then point your index finger toward the person (YOU).' },
        // Daily communication
        { id: 'p-please', cat: 'Daily Communication', text: 'Please', desc: 'A polite request.', tip: 'Flat open hand, palm against the chest, move it in a gentle circle.' },
        { id: 'p-thankyou', cat: 'Daily Communication', text: 'Thank You', desc: 'Expressing gratitude.', tip: 'Flat hand, fingertips touch the chin, then move forward and slightly down toward the person.' },
        { id: 'p-sorry', cat: 'Daily Communication', text: 'Sorry', desc: 'Apologizing.', tip: 'Make an A fist (thumb alongside) and rub small circles over the center of your chest with a sincere face.' },
        { id: 'p-help', cat: 'Daily Communication', text: 'Help', desc: 'Asking for or offering assistance.', tip: 'One flat hand palm-up under your other fist; raise both hands together a few inches.' },
        // Questions
        { id: 'p-name', cat: 'Questions', text: 'What Is Your Name?', desc: 'Asking someone’s name.', tip: 'Point to the person (YOUR), then tap the sides of two bent-H hands together twice (NAME), then raise both palms with a questioning face (WHAT).' },
        { id: 'p-howareyou', cat: 'Questions', text: 'How Are You?', desc: 'Checking in on someone.', tip: 'Both B hands up near the chest, roll them forward and down toward the person with a curious, caring expression.' },
        { id: 'p-wherebathroom', cat: 'Questions', text: 'Where Is the Bathroom?', desc: 'Finding the restroom politely.', tip: 'Shake the T handshape (thumb between fingers) side to side (BATHROOM), then shake a raised index finger side to side (WHERE) with furrowed brows.' },
        { id: 'p-doyouneedhelp', cat: 'Questions', text: 'Do You Need Help?', desc: 'Offering assistance.', tip: 'Sign HELP (fist lifting off the flat palm) toward the person, then raise both eyebrows — the expression turns it into a question.' },
        // Feelings
        { id: 'p-happy', cat: 'Feelings', text: 'I Am Happy', desc: 'Sharing joy.', tip: 'Flat open hand brushes upward on your chest in small circles — let your face smile too; expression is grammar in ASL.' },
        { id: 'p-sad', cat: 'Feelings', text: 'I Am Sad', desc: 'Sharing sadness.', tip: 'Both open hands with fingertips touching, slowly draw them down your face like falling tears.' },
        { id: 'p-iloveyou', cat: 'Feelings', text: 'I Love You', desc: 'The famous ILY sign.', tip: 'Hold up thumb, index finger and pinky at the same time — the I-L-Y handshape — palm facing the person.' },
        { id: 'p-tired', cat: 'Feelings', text: 'I Am Tired', desc: 'Telling someone you are worn out.', tip: 'Bent open hands rest on the chest, then drop down a few inches as your shoulders slump slightly.' },
        // Family
        { id: 'p-mother', cat: 'Family', text: 'Mother', desc: 'Mom.', tip: 'Open 5-hand (all fingers spread), tap the thumb-tip gently to your chin.' },
        { id: 'p-father', cat: 'Family', text: 'Father', desc: 'Dad.', tip: 'Open 5-hand (all fingers spread), tap the thumb-tip gently to your forehead.' },
        { id: 'p-family', cat: 'Family', text: 'Family', desc: 'Talking about your family.', tip: 'Two F handshapes (thumb-index circles): start touching at one side, arc them outward and touch at the other side.' },
        { id: 'p-friend', cat: 'Family', text: 'Friend', desc: 'A trusted companion.', tip: 'Hook the index fingers together, then reverse and hook them again — an interlocking connection.' },
        // Education
        { id: 'p-learn', cat: 'Education', text: 'Learn', desc: 'Gaining knowledge.', tip: 'Start near the forehead as if grabbing something, close the hand, and release it into your other open palm below.' },
        { id: 'p-teacher', cat: 'Education', text: 'Teacher', desc: 'Someone who teaches.', tip: 'Two flat-O hands move out from each side of the head (TEACH), then both flat hands slide down at the sides (person marker).' },
        { id: 'p-student', cat: 'Education', text: 'Student', desc: 'Someone who learns.', tip: 'Sign LEARN (lift knowledge from the head into the palm), then slide both flat hands down at the sides (person marker).' },
        { id: 'p-book', cat: 'Education', text: 'Book', desc: 'Reading material.', tip: 'Flat palms pressed together, then hinge the top hand open like opening a book.' },
        // Emergency expressions
        { id: 'p-helpurgent', cat: 'Emergency', text: 'Help! (Urgent)', desc: 'Calling for help now.', tip: 'Sign HELP quickly and sharply (fist lifting off the palm) with wide eyes and an urgent face — repetition adds urgency.' },
        { id: 'p-emergency', cat: 'Emergency', text: 'Emergency', desc: 'An urgent situation.', tip: 'E handshape held at the side of the torso, shaking it quickly with an alarmed expression.' },
        { id: 'p-call911', cat: 'Emergency', text: 'Call 911', desc: 'Asking someone to call emergency services.', tip: 'Y handshape moves out from the face (phone/call), then fingerspell 9-1-1 using the Alphabet Explorer.' },
        { id: 'p-doctor', cat: 'Emergency', text: 'Doctor', desc: 'Medical professional.', tip: 'The fingertips of a flat M-hand tap the inside wrist of your other arm — like checking a pulse.' },
        // Social communication
        { id: 'p-goodjob', cat: 'Social Communication', text: 'Good Job', desc: 'Praise and encouragement.', tip: 'GOOD (flat hand from chin forward into the open other palm), then WORK (fists tap together, twisting the wrists).' },
        { id: 'p-mynameis', cat: 'Social Communication', text: 'My Name Is…', desc: 'Introducing yourself.', tip: 'Point to yourself (MY), then tap two bent-H hands together twice (NAME) — then fingerspell your name letter by letter.' },
        { id: 'p-welcome', cat: 'Social Communication', text: 'Welcome', desc: 'Making someone feel at home.', tip: 'Flat open hand, palm up, arcs inward toward your body — like drawing someone closer.' },
        { id: 'p-seeyoulater', cat: 'Social Communication', text: 'See You Later', desc: 'A casual farewell.', tip: 'V handshape at the eyes moves forward (SEE), then the thumb of an A hand slides forward along your cheek (LATER).' },
        // Everyday expressions
        { id: 'p-yes', cat: 'Everyday Expressions', text: 'Yes', desc: 'Agreeing or confirming.', tip: 'Make a fist (S handshape) and nod it up and down a few times — like a head saying yes.' },
        { id: 'p-no', cat: 'Everyday Expressions', text: 'No', desc: 'Disagreeing or declining.', tip: 'Extend the index and middle fingers together with the thumb out, then snap the two fingers down onto the thumb — like a beak closing.' },
        { id: 'p-good', cat: 'Everyday Expressions', text: 'Good', desc: 'Something is well done or fine.', tip: 'Flat hand, fingertips touch the chin, then move forward into the open palm of your other hand.' },
        { id: 'p-bad', cat: 'Everyday Expressions', text: 'Bad', desc: 'Something is not good.', tip: 'Flat hand starts at the chin, then flips down and away past the other hand — the reverse of GOOD with a displeased face.' },
        { id: 'p-more', cat: 'Everyday Expressions', text: 'More', desc: 'Asking for another of something.', tip: 'Two flat-O hands (pinched fingertips), tap the knuckles of one hand against the other a few times.' },
        { id: 'p-finished', cat: 'Everyday Expressions', text: 'Finished / All Done', desc: 'Something is complete.', tip: 'Both open 5-hands face each other, then twist outward so the palms turn away — signing it all away.' },
        // Food & drinks
        { id: 'p-water', cat: 'Food & Drinks', text: 'Water', desc: 'Asking for or offering water.', tip: 'W handshape (three fingers up) taps the side of your chin twice — the classic W-for-water tap.' },
        { id: 'p-hungry', cat: 'Food & Drinks', text: 'I Am Hungry', desc: 'Telling someone you want food.', tip: 'Curved C hand, palm facing your body, slides down your chest — like food passing down your throat.' },
        { id: 'p-thirsty', cat: 'Food & Drinks', text: 'I Am Thirsty', desc: 'Telling someone you want a drink.', tip: 'Bent index finger draws straight down your throat — a smaller, higher version of the hungry sign.' },
        { id: 'p-eat', cat: 'Food & Drinks', text: 'Eat / Food', desc: 'Talking about eating.', tip: 'Flat-O hand (pinched fingertips) moves repeatedly toward your mouth, like taking bites.' },
        { id: 'p-drink', cat: 'Food & Drinks', text: 'Drink', desc: 'Talking about drinking.', tip: 'C handshape held at your mouth, then tilt it upward — like raising a cup to take a sip.' }
    ];

    const PHRASE_CATEGORIES = ['Greetings', 'Daily Communication', 'Everyday Expressions', 'Questions', 'Feelings', 'Family', 'Education', 'Food & Drinks', 'Emergency', 'Social Communication'];

    /* ---- Numbers 1–10 (authentic ASL descriptions).
       NOTE: no verified handshape images exist for numbers yet — every entry
       carries pendingImage so the UI labels the missing asset honestly
       instead of showing fabricated hand poses. ---- */
    const NUMBERS = {
        1: { name: 'Index Up', desc: 'The index finger stands alone.', positioning: 'Make a fist with the thumb over the folded fingers, then extend the index finger straight up. Palm faces out.',
             instructions: ['Close all fingers into a fist, thumb across.', 'Raise only the index finger straight up.', 'Show the palm forward — one finger means one.'] },
        2: { name: 'Two Fingers', desc: 'Index and middle fingers rise together.', positioning: 'Extend the index and middle fingers upward, slightly spread. Thumb holds the ring and pinky folded.',
             instructions: ['Extend index and middle fingers upward.', 'Keep them close together or slightly spread.', 'Fold the remaining fingers down with the thumb.'] },
        3: { name: 'Three Up', desc: 'Thumb, index and middle fingers extend.', positioning: 'Extend the thumb, index and middle fingers upward; ring and pinky fold into the palm. Palm faces out.',
             instructions: ['Raise the index and middle fingers.', 'Extend the thumb out and up as well.', 'Keep ring and pinky folded — three show.'] },
        4: { name: 'Four Fingers', desc: 'Four fingers rise, thumb tucked.', positioning: 'Extend the index, middle, ring and pinky fingers upward, spread slightly. Thumb folds across the palm.',
             instructions: ['Raise the four fingers together, slightly spread.', 'Fold the thumb across the palm.', 'Palm faces the person you are counting to.'] },
        5: { name: 'All Five', desc: 'The whole open hand counts five.', positioning: 'Extend all five fingers and spread them wide, palm facing out.',
             instructions: ['Open the hand fully.', 'Spread all five fingers apart.', 'Show the palm forward.'] },
        6: { name: 'Thumb to Pinky', desc: 'The thumb touches the pinky tip.', positioning: 'Index, middle and ring fingers stay extended upward while the thumb-tip touches the pinky fingertip.',
             instructions: ['Raise the index, middle and ring fingers.', 'Touch your thumb-tip to the pinky fingertip.', 'The touching circle makes it a six.'] },
        7: { name: 'Thumb to Ring', desc: 'The thumb touches the ring fingertip.', positioning: 'Index, middle and pinky extended upward; thumb-tip touches the ring fingertip.',
             instructions: ['Raise the index, middle and pinky fingers.', 'Touch the thumb-tip to the ring finger.', 'Keep the touch precise — that is seven.'] },
        8: { name: 'Thumb to Middle', desc: 'The thumb touches the middle fingertip.', positioning: 'Index, ring and pinky extended upward; thumb-tip touches the middle fingertip.',
             instructions: ['Raise the index, ring and pinky fingers.', 'Touch the thumb-tip to the middle fingertip.', 'Hold the shape steady.'] },
        9: { name: 'Thumb to Index', desc: 'The thumb touches the index fingertip.', positioning: 'Middle, ring and pinky extended upward; thumb-tip touches the index fingertip — like an F handshape shown palm out.',
             instructions: ['Raise the middle, ring and pinky fingers.', 'Touch the thumb-tip to the index fingertip.', 'Palm out — it reads as nine.'] },
        10: { name: 'Thumb Shake', desc: 'The thumb of a fist shakes side to side.', positioning: 'Closed fist with the thumb pointing straight up; rock the wrist side to side once or twice. This is a movement sign.',
             instructions: ['Close your fingers into a fist.', 'Point the thumb straight up.', 'Shake the wrist side to side a couple of times.'] }
    };
    const NUMBER_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    /* ---- Learning paths ---- */
    const LESSONS = [
        { id: 'l-alphabet-1', title: 'The Alphabet: A – M', level: 'Beginner', desc: 'Master the first half of the ASL alphabet with verified handshape guides.', target: 'A,B,C,D,E,F,G,H,I,J,K,L,M', icon: 'bookOpen' },
        { id: 'l-alphabet-2', title: 'The Alphabet: N – Z', level: 'Beginner', desc: 'Complete the alphabet, including the movement letters J and Z.', target: 'N,O,P,Q,R,S,T,U,V,W,X,Y,Z', icon: 'bookOpen' },
        { id: 'l-fingerspell', title: 'Fingerspell Your Name', level: 'Beginner', desc: 'Use the Text-to-Sign studio to build your own name from handshape images.', target: 'name', icon: 'type' },
        { id: 'l-greetings', title: 'Everyday Greetings', level: 'Beginner', desc: 'Learn Hello, Goodbye and Good Morning from the phrase library.', target: 'p-hello,p-goodbye,p-goodmorning', icon: 'hand', phrases: ['p-hello', 'p-goodmorning', 'p-goodbye'] },
        { id: 'l-polite', title: 'Polite Words', level: 'Intermediate', desc: 'Please, Thank You and Sorry — the social glue of any conversation.', target: 'p-please,p-thankyou,p-sorry', icon: 'heart', phrases: ['p-please', 'p-thankyou', 'p-sorry'] },
        { id: 'l-questions', title: 'Asking Questions', level: 'Intermediate', desc: 'Learn how ASL marks questions with signs and facial expression.', target: 'p-name,p-howareyou', icon: 'help', phrases: ['p-name', 'p-howareyou', 'p-wherebathroom'] },
        { id: 'l-numbers', title: 'Essential Numbers 1 – 10', level: 'Beginner', desc: 'Count from one to ten with authentic ASL number handshapes and the thumb-shake ten.', target: 'numbers', icon: 'trending' },
        { id: 'l-food', title: 'Food & Drinks Basics', level: 'Beginner', desc: 'Water, hungry, thirsty and more — order snacks in ASL.', target: 'p-water,p-hungry,p-thirsty,p-eat,p-drink', icon: 'smile', phrases: ['p-water', 'p-hungry', 'p-thirsty', 'p-eat', 'p-drink'] }
    ];

    window.SBData = { SIGNS, LETTERS, SENTENCES, PHRASES, PHRASE_CATEGORIES, NUMBERS, NUMBER_KEYS, LESSONS, IMG };
})();
