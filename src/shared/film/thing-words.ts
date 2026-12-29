// Everyday words for things a film might need, sorted by the category they usually go in. Auto Tag
// looks for these. Nothing here is clever: it's a list, so it works offline and always does the same.
//
//   umbrella           counts wherever it's written, one or many
//   watch?             can also be something you do, so it only counts after "a", "the", "her" and so on
//   camera!            only counts when it's somebody's or a new one, because "the camera" is usually yours
//   rain? = raining    another way of writing the same thing, which always counts

const props = `
  umbrella, parasol, walking stick, cane, crutch, wheelchair, stretcher, pram, stroller, shopping trolley,
  letter, love letter, envelope, postcard, note?, sticky note = post-it note / post-it, newspaper, magazine, comic book, book, notebook, sketchbook, scrapbook, textbook, storybook, diary, journal, logbook,
  photo album, photo = photograph, Polaroid, picture?, drawing?, map?, treasure map, menu, receipt, cheque, ticket, passport, birth certificate, certificate, document, contract?, blueprint,
  paper?, folder, file?, clipboard, business card, credit card, card?, playing cards, driver's licence = drivers licence / driver's license, library card, ID card, name tag = nametag,
  phone?, mobile phone, cell phone = cellphone, smartphone, flip phone, mobile?, telephone, payphone, phone charger, laptop, computer, tablet, keyboard, TV remote = remote control,
  camera!, video camera, film camera, disposable camera, camcorder, film reel, tripod, headphones, earphones, earbuds, microphone, megaphone,
  radio?, walkie-talkie, record?, vinyl record, record player, cassette, cassette tape, cassette player, tape recorder, typewriter, answering machine, Walkman, CD, CD player, videotape = VHS tape,
  torch, flashlight, lantern, candle, matchbox, matchstick, match?, lighter?, cigarette, cigar, pipe?, ashtray, vape?,
  pen, pencil, pencil case, crayon, marker?, chalk, paintbrush, paint?, paint tin, canvas, easel, spray can,
  key? = keys, car key, house key, key ring = keyring, padlock, wallet, purse?, handbag, backpack, school bag = schoolbag, suitcase, briefcase, satchel,
  duffel bag, tote bag, luggage, bag, shopping bag, paper bag, plastic bag, garbage bag = bin bag / rubbish bag, sleeping bag, toolbox = tool box, lunchbox = lunch box,
  box, cardboard box, shoebox = shoe box, package, parcel, birthday present, Christmas present, wrapped present, gift, wrapping paper, birthday card, Christmas card, greeting card,
  cup?, paper cup, coffee cup, teacup = tea cup, mug, glass?, wine glass, champagne glass, shot glass, bottle, water bottle, beer bottle, wine bottle, bottle opener, bottle cap, flask, hip flask, thermos, jug, jar,
  teapot, kettle, saucepan, frying pan, plate, bowl, fork?, spoon, teaspoon, butter knife, chopsticks = chopstick, cutlery, tray, napkin, tin can, beer can, soft drink can, watering can,
  coffee, takeaway coffee, tea, beer, wine, champagne, whisky = whiskey, milk, juice, lemonade, milkshake, soft drink, hot chocolate,
  sandwich, pizza, cake, birthday cake, wedding cake, cupcake, biscuit, cookie, bread, toast?, egg, apple, banana, lemon, watermelon, ice cream, ice-cream cone, popcorn, chocolate, chewing gum,
  lollipop, noodles, soup, salad, pasta, burger, hot dog, pie, sausage roll, lamington, doughnut = donut, cereal, groceries,
  medicine, pill, pill bottle, syringe, stethoscope, thermometer, first aid kit, fire extinguisher,
  money, cash, coin, piggy bank, dice, chess set, chessboard, chess piece, board game, jigsaw puzzle, toy?, teddy bear, teddy, soft toy, rag doll, doll, dollhouse = doll's house, yo-yo, train set, toy box = toybox,
  ball, football?, footy, soccer ball, basketball?, tennis ball, cricket ball, beach ball, cricket bat, baseball bat, tennis racquet = tennis racket, golf club, skateboard, surfboard, boogie board, kite, balloon,
  flowers = flower, bouquet, rose?, tulip, sunflower, daffodil, daisies, lilies, petal, wreath, urn, coffin, casket, trophy, medal,
  compass, binoculars, telescope, magnifying glass, hourglass, snow globe, music box, jewellery box = jewelry box, globe, calculator, stopwatch, alarm clock,
  guitar, acoustic guitar, electric guitar, guitar case, violin, cello, trumpet, flute, harmonica, ukulele, saxophone, tambourine, drum?, drumsticks, sheet music,
  hairbrush, comb?, toothbrush, toothpaste, towel, soap, tissue, tissue box, handkerchief, toilet paper, razor, hand mirror, perfume, hairdryer = hair dryer,
  scissors, sticky tape, gaffer tape, string, glue, rope, chain?, hook?, handcuffs, badge, whistle?, flag?, dog lead = dog leash, dog collar, dog tag, dog bowl,
  knife, pocket knife = pocketknife, gun, pistol, rifle?, shotgun, revolver, handgun, bullet, sword, dagger, axe, bow and arrow, baton,
  hammer?, screwdriver, wrench?, spanner, crowbar, shovel?, spade, rake?, bucket, mop?, broom, sponge, wheelbarrow, lawnmower = lawn mower, garden hose,
  fishing rod, fishing net, tackle box, bait box, esky, picnic basket, picnic rug = picnic blanket, basket, tent, oar, life jacket, life ring = lifebuoy, anchor?, message in a bottle,
  USB stick, hard drive, memory card, game controller, seashell = sea shell, feather, confetti, shopping list, crystal ball, wand, rubber duck, bubble wrap, projector, bell?, dishes = dish, hot chips = hot chip, chips?`;

const wardrobe = `
  coat, overcoat, raincoat = rain coat, trench coat, lab coat, winter coat, puffer jacket, leather jacket, denim jacket, jacket, blazer, hoodie, jumper, sweater, sweatshirt, cardigan, vest, waistcoat,
  shirt, T-shirt = tee shirt / tshirt, polo shirt, singlet, blouse,
  dress?, sundress, summer dress, party dress, evening dress, school dress, wedding dress, ball gown, gown, skirt, trousers, pants?, track pants = trackpants, tracksuit, jeans, shorts, leggings, overalls, apron, uniform, school uniform,
  suit?, business suit, space suit = spacesuit, tuxedo, tie?, school tie, bow tie = bowtie, belt?, tool belt, scarf, headscarf, gloves = glove, boxing gloves, mittens, shawl, poncho, sari, kimono, kilt,
  shoe, school shoe, running shoe, ballet shoe, high heels, heels?, sneakers = sneaker, boots? = boot, work boot, hiking boot, cowboy boot, gumboots = gumboot, sandals = sandal, slippers = slipper, socks = sock, stockings, tights, shoelace, clothes, outfit,
  hat, sunhat = sun hat, party hat, top hat, cap?, baseball cap, swimming cap, beanie, helmet, bike helmet, hard hat, crown?, tiara, veil?, headband, wristband,
  pyjamas = pajamas, dressing gown, bathrobe, robe, nightgown, nightie, underwear, bra, swimsuit, bathing suit, bikini, bathers, wetsuit = wet suit, boardshorts = board shorts,
  costume, mask?, face mask, gas mask, cape, cloak, high-vis vest = hi-vis vest, high-vis jacket, scrubs?,
  sunglasses, glasses!, reading glasses, eye patch = eyepatch, necklace, bracelet, locket, earrings = earring, wedding ring, engagement ring, nose ring, ring?, watch?, smartwatch = smart watch, wristwatch, pocket watch, brooch, cufflinks`;

const makeup = `
  blood, fake blood, bruise?, scar?, wound?, black eye, tattoo?, lipstick, mascara, eyeliner, eyeshadow, nail polish, face paint, make-up? = makeup, wig, fake moustache, bandage?, plaster cast, sunburn`;

const setDressing = `
  table, coffee table, dining table, kitchen table, bedside table, side table, pool table, chair, armchair = arm chair, rocking chair, high chair, deckchair = deck chair, plastic chair, stool, bar stool, bench, park bench, pew,
  sofa, couch, beanbag = bean bag, bed, bunk bed, hospital bed, mattress, pillow, cushion, blanket, quilt, doona, bedsheets = bed sheets,
  desk, bookshelf = book shelf, bookcase, shelf, cabinet, filing cabinet, cupboard, chest of drawers, drawer, dresser, wardrobe, coat rack, coat hanger, hat stand, locker, crib,
  lamp, bedside lamp, lampshade, light bulb = lightbulb, street light = streetlight / streetlamp / street lamp / lamp post / lamppost, chandelier, candlestick, candelabra, fairy lights = string lights / Christmas lights, neon sign, paper lantern,
  curtain, blinds?, venetian blinds, rug, carpet, doormat = door mat, mirror?, painting?, poster, picture frame = photo frame, framed photo, tapestry, wallpaper, noticeboard = notice board, whiteboard, blackboard = chalkboard,
  clock, wall clock, grandfather clock, vase, pot plant = potted plant / house plant / houseplant, plant?, hanging basket, Christmas tree, tinsel, bauble,
  television, TV = telly, fridge = refrigerator, oven, stove, microwave, toaster, washing machine, dishwasher, bathtub = bath tub, toilet, shower curtain, fireplace = fire place, ceiling fan, heater, smoke alarm,
  piano, grand piano, piano stool, jukebox, arcade machine, vending machine, cash register, shop counter, mannequin, birdcage = bird cage, fish tank, aquarium,
  street sign, road sign, stop sign, exit sign, sign?, billboard, banner, bunting, streamers, tablecloth, letterbox = letter box / mailbox / mail box, bus shelter, phone booth = phone box / telephone box, traffic light, traffic cone,
  statue, fountain, gravestone = headstone / tombstone, altar, podium, hammock, trampoline, swing set, sandpit, scarecrow, windmill, ladder, crate, barrel?, pallet, rubbish bin = garbage bin / trash can, wheelie bin, clothesline = clothes line / washing line`;

const extras = `
  crowd?, passer-by = passers-by / passerby / passersby, commuter, onlooker, bystander, pedestrian, passenger, customer, shopper, tourist, partygoer, party guest, wedding guest, mourner, guest,
  congregation, spectator, protester = protestor, dog walker, jogger, cyclist, skateboarder, surfer, swimmer, busker, street performer,
  waiter, waitress, bartender, barista, shopkeeper, cashier, receptionist, security guard, police officer, policeman, policewoman, paramedic, nurse?, flight attendant,
  bus driver, taxi driver, cab driver, truck driver, train driver, ferry driver, lifeguard, soldier, sailor, schoolchild = school child / school kid, football team, marching band`;

const vehicles = `
  car, police car, sports car, ute, van, delivery van, campervan = camper van, caravan, truck, fire truck = fire engine, garbage truck, ice cream truck = ice cream van, tow truck, lorry, jeep, four-wheel drive = 4WD, convertible, limousine = limo, hearse,
  taxi, cab, bus, school bus, double-decker bus, tram, train?, steam train, ambulance, tractor, trailer, wagon, forklift, bulldozer,
  motorbike = motor bike / motorcycle, scooter, bicycle, bike, mountain bike, tricycle, unicycle, golf cart, go-kart, horse and cart,
  boat, ferry, ship?, sailboat = sailing boat, yacht, speedboat, rowboat = rowing boat, fishing boat, dinghy, canoe, kayak, raft, jet ski, submarine, tinny,
  plane, aeroplane = airplane, helicopter, hot-air balloon, spaceship = space ship, rocket ship`;

const animals = `
  dog, puppy, guide dog, cat, kitten, horse, pony, donkey, cow, bull, sheep, lamb, goat, pig, piglet, hen, rooster, chook, duck?, duckling, goose, swan,
  bird, seagull, gull, pigeon, crow?, magpie, kookaburra, cockatoo, galah, lorikeet, parrot, budgie, owl, eagle, pelican, ibis, sparrow, raven,
  rabbit, bunny, hamster, guinea pig, mouse?, rat, squirrel, hedgehog, fox, wolf, deer, bear?, monkey, elephant, lion, tiger, camel,
  kangaroo, wallaby, koala, wombat, possum, dingo, emu, echidna, platypus,
  fish?, goldfish, shark, dolphin, whale, seal?, crab, jellyfish, octopus, turtle, tortoise, frog, snake?, lizard, crocodile,
  butterfly, moth, bee, spider, snail, ant, ladybird, firefly, dragonfly`;

const weather = `
  rain? = raining / rained / rainy / rainfall / raindrop, rainstorm, downpour, drizzle? = drizzling / drizzly, rainbow, puddle,
  storm? = stormy / storm cloud, thunderstorm, thunder?, lightning, hail? = hailing / hailstone,
  snow? = snowing / snowed / snowy / snowfall / snowflake, blizzard, sleet, frost? = frosty, icicle,
  wind? = windy, breeze = breezy, gale, fog? = foggy, mist? = misty, haze = hazy, clouds? = cloudy / rain cloud / overcast,
  sunshine = sunny, sunlight, heatwave = heat wave, humidity = humid, flood? = flooded / flooding / floodwater, cyclone, tornado, hurricane, dust storm`;

const sound = `
  siren, footsteps = footstep, doorbell, ringtone, dial tone, alarm?, car alarm, car horn, foghorn, church bell, school bell, train whistle, birdsong, heartbeat, applause,
  white noise, radio static, knock?, thud?, creak?, bang?, scream?, howl?, dog barking, phone ringing`;

const music = `
  music, song, lullaby, melody, hymn, anthem, ballad, jazz, soundtrack, tune?, guitar music, piano music, love song, Christmas carol`;

const effects = `
  fire?, flame, campfire = camp fire, bonfire, smoke?, steam?, sparks?, ember, explosion, fireworks = firework, gunshot = gun shot, gunfire, muzzle flash, bullet hole,
  broken glass, shattered glass, smashed glass, hologram, green screen, smoke machine, rain machine`;

/** By category, using the IDs a film starts with. */
export const thingWords: Record<string, string> = {
  props, wardrobe, makeup, 'set-dressing': setDressing, extras, vehicles, animals, weather, sound, music, effects,
};

/** Phrases with one of those words in them that mean something else. */
export const notThings = `
  box office, book club, book launch, on camera, off camera, camera crew, car crash, car trip, card game, card trick, fire escape, fire exit, fire door, fire drill, paper round, paper trail, dress rehearsal, dress code, dress up, suit up,
  key moment, key change, key light, key part, key to success, ring finger, bus route, bus ride, train ride, boat ride, bike ride, taxi ride, tea party, tea towel, tea time,
  football match, football game, football practice, football season, basketball game, basketball practice, tennis match, chess match, cricket match, soccer match, match point,
  train of thought, train tracks, train track, train line, bird's eye, worm's eye, cat's eye, bear hug, storm drain, wind chime, wind chimes, wind turbine, second wind,
  glass door, glass doors, glass window, glass windows, glass wall, glass walls, glass ceiling, glass roof, window box, flower bed, sea bed, river bed, seat belt, phone call, phone calls, phone number, phone conversation, mobile home, record label, record deal, on record,
  picture perfect, picture this, mirror image, plant life, sign language, sign of, signs of, file name, table tennis, pillow talk, lighter shade, lighter colour, lighter note, horse race, letter by letter,
  passenger seat, passenger side, passenger door, passenger window, driver's seat, song title, music video, music teacher, music lesson, guitar solo, guitar lesson, piano lesson, piano teacher, whale watching, bird watching, crowd control,
  mask of, under fire, on fire, open fire, cloud nine, smoke break, coffee break, tea break, coffee date, off the hook, under the weather, black eyes, on the glass, against the glass, through the glass, behind the glass, to the glass`;

/** After one of these, a thing is only part of the name of a place: a coffee shop, a bus stop. */
export const placeWords = `
  shop, shops, store, stores, house, houses, station, stations, stop, park, yard, yards, lot, lots, factory, factories, rank, lane, lanes, field, fields, court, courts, pitch, club, clubs,
  market, markets, room, rooms, bar, bars, gallery, office, offices, centre, center, museum, school, garden, gardens, depot, terminal, wharf, dealership, crossing, bay, street, road, avenue, creek, island, hill, beach, point, cellar, aisle, section,
  ramp, jetty, pier, marina, harbour, harbor, showroom, hall, hospital, farm, track, tracks, trail, shed, stables, stadium, oval, zone`;

/** Words that say what a thing always looks like, so a red umbrella and a blue one are two things. */
export const describingWords = `
  red, orange, yellow, green, blue, purple, pink, white, black, grey, gray, brown, beige, cream, gold, golden, silver, navy, maroon, crimson, scarlet, turquoise, teal, violet, lilac, bronze, copper, ivory, khaki,
  small, little, tiny, big, large, huge, giant, enormous, long, short, tall, wide, narrow, mini, oversized, round, square, oval,
  wooden, metal, leather, plastic, glass, paper, cardboard, steel, iron, brass, tin, stone, marble, concrete, ceramic, porcelain, china, clay, rubber, cotton, silk, satin, velvet, lace, linen, denim, wool, woollen, woolen,
  tweed, corduroy, fur, straw, wicker, bamboo, felt, knitted, crystal, diamond, pearl, stuffed, cuddly, origami,
  old, new, vintage, antique, ancient, retro, modern, homemade, handmade, handwritten, toy, model, miniature, inflatable, electric, folding,
  striped, spotted, checked, chequered, plaid, tartan, floral, patterned`;
/** "Light blue" describes something, but "light" on its own doesn't. */
export const shades = 'light, dark, pale, bright, deep';
/** A paper boat or a toy car is a prop, not something to drive. */
export const pretend = 'toy, model, miniature, paper, cardboard, origami, rubber, stuffed, cuddly, plastic, clay, ceramic, porcelain, china, crystal';

/** A cup of tea is one thing, not a cup and some tea. */
export const containers = 'cup, mug, glass, wine glass, bottle, jug, jar, flask, thermos, bowl, plate, tray, box, cardboard box, bag, plastic bag, paper bag, basket, bucket, crate, barrel, vase';
export const contents = 'water, rum, vodka, gin, sugar, salt, flour, honey, jam, ink, sand, dirt, soil, ice, petrol, oil, lollies, chips, sweets, food, shopping, clothes, tools, fruit, rubbish, junk';

/** What comes before the name of a thing. Some only go with one of them, and some only with several. */
export const beforeAny = `
  the, his, her, their, my, your, our, its, some, any, more, whose, there's, of, with, in, into, on, onto, by, for, from, under, over, behind, beside, near, inside, through, against, around, across, up, out, down, off, between, among, towards, toward,
  holds, holding, held, carries, carrying, carried, carry, grabs, grabbing, grab, wears, wearing, wear, takes, taking, take, brings, bringing, bring, buys, buying, buy, wants, want, needs, need, finds, finding, find, sees, seeing, see, hears, hearing, hear, smells,
  playing, plays, throws, drops, reads, writes, draws, lights, opens, closes, sells, selling, makes, making`;
export const beforeOne = 'a, an, this, that, each, every, another, one, first, second, last, next, same, other, only';
export const beforeSeveral = 'these, those, two, three, four, five, six, seven, eight, nine, ten, both, several, many, few, all, dozens, hundreds, other, last, first';
/** These belong to somebody, or say that it's the first we've seen of it. */
export const owners = 'a, an, another, his, her, their, my, your, our, of, wears, wearing, wear';
/** What something's like today. A wet coat is still the same coat, so these aren't part of its name. */
export const looks = `
  wet, dirty, clean, muddy, dusty, shiny, rusty, heavy, empty, full, fresh, spare, real, fake, broken, torn, worn, faded, battered, tattered, crumpled, cracked, folded, burnt, forgotten, lost, matching, framed,
  soft, light, gentle, thick, thin, loud, faint, distant, sudden, sharp, steady, constant, endless, cold, warm, hot, freezing, icy, howling, driving, pouring, torrential, strong,
  morning, evening, afternoon, summer, winter, autumn, spring, sea`;
/** Before one of these, a word like "watches" is something somebody's doing: "Watches the sea", "Rings his mum". */
export const objects = 'the, a, an, his, her, their, my, your, our, its, this, that, these, those, him, them, me, us, you, it, everyone, someone, each, as, up, away, back, again';
/** Something that isn't there doesn't need tagging. */
export const missing = "no, without, not, never, nor, isn't, wasn't, aren't, weren't, hasn't, doesn't";
/** What comes before a thing that something else is only compared with. */
export const comparing = 'like, as, than';
/** People's names as often as they're things, when they start a sentence. */
export const alsoNames = 'rose, sunny, misty, stormy, gale, wolf, bear, fox, cat, gull, crow, apple, raven, teddy, bunny, lamb';

/** Reads one of the lists above. */
export const wordList = (words: string): string[] => words.split(',').map((word) => word.trim()).filter(Boolean);
