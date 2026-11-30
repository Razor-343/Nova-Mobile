import type { RivalDef } from '../schema';
/** Named rival pilots with memory (A1). Lines are spoken over comms when met again after the event. */
export const RIVALS: RivalDef[] = [
  { id: 'cinder', name: 'Cinder', callsign: 'Cinder', faction: 'ashen', portrait: 20, ship: 'revenant',
    oneLine: 'She hunts whoever holds the relic, and she would rather not be right about why.',
    patrols: ['ashen', 'covenant', 'concord'],
    lines: {
      first: [
        'You carry something that answers. I am sorry. I am going to take it from you.',
        'Do not run yet. I only want to look at you. Most of them do not like it.',
        'It hums in your hold. I can hear it from here. Can you not?',
      ],
      spared: [
        'You let me go. I will remember that. It will not change what I have to do.',
        'I should have thanked you last time. Consider it said. Now, the relic.',
        'Mercy again. It is a kind habit. The dead of my crew had it too.',
      ],
      killedAlly: [
        'That ship had a name and a crew. I knew the sound of it. So will you.',
        'You spent someone who trusted you. I am not saying it to be cruel.',
      ],
      robbed: [
        'You took from me. I will not take it back. I will only keep following.',
        'My hold is lighter. Yours is not. We both know which of us is carrying more.',
        'Take what you like. It is not what I came for, and you know it.',
      ],
      helped: [
        'You helped me. That makes this harder, and I suspect you meant it to.',
        'Your kindness is noted. It does not open the gate any wider for you.',
        'Thank you. I wish you had not done it. Then I could hate this properly.',
      ],
      fled: [
        'You ran. It was sensible. It will not stay sensible for long.',
        'There is nowhere quiet enough to hide it. I have looked. Believe me.',
        'I let you go on. I am patient. The ruins taught me that.',
      ],
      beaten: [
        'You are better than I hoped. That frightens me more than the relic.',
        'Hull gone, and I am still not wrong. Put that in your records.',
        'Do what you like with me. Whatever wakes next will not ask.',
      ],
    } },
  { id: 'gutter', name: 'Dessa Rook', callsign: 'Gutter', faction: 'redwake', portrait: 21, ship: 'marauder',
    oneLine: 'She counts every rivet, crate and heartbeat in the room, and then bills you for the total.',
    patrols: ['redwake', 'freehold', 'independent'],
    lines: {
      first: [
        'Two hundred and twelve rivets on your hull. Three missing. I am counting your fear too.',
        'Four cargo bays, one full. Hands up, hold open. I will do the sums.',
        'You have nine seconds to pay. I counted them, so do not argue.',
      ],
      spared: [
        'You left me one engine and one chance. I have counted it. I owe you exactly one.',
        'That was forty seconds of mercy. I am keeping the receipt.',
        'You did not shoot. Tally it however you like, I am still ahead.',
      ],
      killedAlly: [
        'One of mine, gone. I have the number. It is not small, and you will pay it all.',
        'Eleven crew on that hull. I counted. Now you owe me eleven.',
      ],
      robbed: [
        'You lifted my cargo. Fourteen crates. I know every one by weight.',
        'Thief. I have a list, and you are line one. Hello again, line one.',
        'You took what was mine. Everything else I own is counted, so I noticed.',
      ],
      helped: [
        'You fixed my hull. That is two plates and a seal. I will pay in kind, eventually.',
        'You helped. I have written down what it cost you. I am a fair woman.',
        'Kind of you. I counted every minute. It adds up to something like trust.',
      ],
      fled: [
        'You ran at one hundred and ten kilometres a second. I clocked it. Slow.',
        'Three jumps, I followed two. I always get the third.',
        'You left cargo hanging in the air. I counted that too. Thank you.',
      ],
      beaten: [
        'You put me down in nineteen shots. I wanted to know the number.',
        'Count it however you like. I will be back, and I will be more accurate.',
        'You are the best I have counted. It is not a compliment, only a figure.',
      ],
    } },
  { id: 'longshot', name: 'Imre Vask', callsign: 'Longshot', faction: 'hegemony', portrait: 22, ship: 'talon',
    oneLine: 'A Hegemony ace who takes every shot at maximum range and never explains why it works.',
    patrols: ['hegemony', 'korvane', 'stellan'],
    lines: {
      first: [
        'Longshot, Hegemony. I am a long way off. That is deliberate.',
        'Marshal Korvath sends his regards. I send the first round.',
        'Heading noted, hold noted. Please keep it steady. I would hate to waste ammunition.',
      ],
      spared: [
        'You declined the shot. Noted. It was the right shot. Pity.',
        'I owe you a clean exit. I do not like owing. Do not get comfortable.',
        'Spared. The Marshal would call it weakness. I call it range management.',
      ],
      killedAlly: [
        'A Hegemony hull, lost to you. I have your signature. It is a short list.',
        'You killed one of ours. The Marshal has asked me to be precise about it.',
      ],
      robbed: [
        'You took Hegemony stock. The paperwork is large and the range is not.',
        'Cargo lifted. That is a fine and a hunt, in that order.',
        'You helped yourself. I will help myself in return, from about six thousand metres.',
      ],
      helped: [
        'You assisted a Hegemony pilot. The Marshal will hear of it. I will see he does.',
        'Good turn. I will return it in kind, at a considerable distance.',
        'You gave aid. Rare. I am adjusting my aim, slightly, in your favour.',
      ],
      fled: [
        'You ran. I covered the distance anyway. It is rarely far enough for you.',
        'Hard to catch what leaves. Harder to forget it. I am good at both.',
        'You broke contact. So did I, on purpose. We shall finish this at range.',
      ],
      beaten: [
        'Well flown. I will be filing a report that makes me look better than that.',
        'Put me down. Fine. The distance was a mistake. I will fix the distance.',
        'You closed on me. Nobody does that. I am annoyed and also impressed.',
      ],
    } },
  { id: 'tally', name: 'Kessa Moir', callsign: 'Tally', faction: 'combine', portrait: 23, ship: 'dividend',
    oneLine: 'A Combine escort pilot who runs every encounter as a ledger, and is open to a better offer.',
    patrols: ['combine', 'freehold', 'aurelian'],
    lines: {
      first: [
        'Tally, Combine escort. Same lane, same cargo, so we are competitors. Smile, it is free.',
        'You are on my route. Not a threat, an expense. Let us keep it cheap.',
        'Another trader. Fine. First one to the dock gets the margin.',
      ],
      spared: [
        'You let me off. I have written it down as a favour, which I may redeem.',
        'Kind of you. I will make it worth your while, or at least not expensive.',
        'You showed restraint. The Combine rewards that. I might.',
      ],
      killedAlly: [
        'One of ours, written off. The Combine does not forgive a write-off. Neither do I.',
        'My friend, expired. I am sending you the invoice. It is large.',
      ],
      robbed: [
        'You took my cargo. Unwise. I am adding interest, which is how I say hello.',
        'Theft is a bad business model. Let me show you a better one over there.',
        'You lifted my crates. I am prepared to settle this for a fair price.',
      ],
      helped: [
        'You helped. I do not forget a good deal. What are you after?',
        'Thank you. I am sending a discount on whatever you buy next.',
        'Assistance received. Consider us even, or better, consider us partners.',
      ],
      fled: [
        'You ran out on me. Disappointing. I was about to quote you something nice.',
        'Running is bad for business. Mine, mostly. Come back and we will talk terms.',
        'You skipped the toll. I have added it to the bill.',
      ],
      beaten: [
        'You bested me. Congratulations. Shall we discuss what the win is worth?',
        'Down, but solvent. Next time I will insure better.',
        'Fair fight. I will take it as a business loss and a lesson.',
      ],
    } },
  { id: 'halo', name: 'Yara Quint', callsign: 'Halo', faction: 'freehold', portrait: 24, ship: 'minuteman',
    oneLine: 'A Freehold militia pilot with a bright laugh, a sharp temper, and a habit of racing you to the dock.',
    patrols: ['freehold', 'independent', 'concord'],
    lines: {
      first: [
        'Halo, Freehold militia. Race you to the beacon. Loser buys the first round.',
        'Nice ship. Not as nice as mine. Prove me wrong, I dare you.',
        'You are in my lane. I will let it slide if you are quick about it.',
      ],
      spared: [
        'You could have finished me. You did not. I am going to be so annoying about it.',
        'I owe you one, and I always pay up. Keep an ear on the channel.',
        'Spared me, huh. That is how you make a friend. Or a very motivated enemy.',
      ],
      killedAlly: [
        'That was my wingmate. I do not race you any more. I hunt you.',
        'You killed someone I flew with. I will not forget the name.',
      ],
      robbed: [
        'You took my cargo. Hey. That was funny until it was not. Give it back.',
        'Stealing from me? Bold. I am going to enjoy this a lot less than you think.',
        'My hold, your hold. I know the difference, and so do you.',
      ],
      helped: [
        'You helped me out there! I never forget that. Drinks are on me.',
        'You pulled me out of a hard spot. I owe you a flight, any lane, any time.',
        'Thanks. Truly. Do not tell anyone I said it twice.',
      ],
      fled: [
        'You ran! That is just not racing. Come on, take the lane.',
        'You bolted. I am not mad. I am faster, and I know where you went.',
        'Hey, wait up. You do not get to retire from our rivalry, it is brand new.',
      ],
      beaten: [
        'You beat me. Good. I needed that. Do not do it again, or do, and I will improve.',
        'Fair and square. Fine. Rematch at the next beacon, my treat.',
        'You were better today. Tomorrow is mine. Say hi to your engines.',
      ],
    } },
  { id: 'sexton', name: 'Thaddeus Voll', callsign: 'Sexton', faction: 'ashen', portrait: 25, ship: 'mourner',
    oneLine: 'An Ashen Court captain who speaks of every battle as a burial and everyone he meets as a mourner.',
    patrols: ['ashen', 'covenant', 'orison'],
    lines: {
      first: [
        'Sexton, Ashen Court. I am here to bury what you carry. You may attend.',
        'The Dirge is loud tonight. You are carrying it. I will lay it to rest.',
        'Be calm. This is a ceremony. You are the principal guest.',
      ],
      spared: [
        'You granted me my own burial a little later. I am grateful, in my fashion.',
        'Mercy is rare at funerals. I will remember it, and not forgive it.',
        'You spared me. Cinder would call that a debt. I call it an awkward silence.',
      ],
      killedAlly: [
        'You sent one of ours to the long quiet. I say the words for them now. Then for you.',
        'A brother of the Court, lost. I have prepared your service already.',
      ],
      robbed: [
        'You took from the dead and the bereaved. That is two different crimes.',
        'My hold is lighter. I have said a short prayer for your hands.',
        'Taking what was left in my keeping. It is noted. In the register, in ink.',
      ],
      helped: [
        'You helped the Court. Most would not. I will say a better word over you.',
        'Kindness at a funeral. Rare. I will let it count for something.',
        'Thank you. I do not say it often. It sounds odd in my voice.',
      ],
      fled: [
        'You left before the rites ended. Rude. We will resume.',
        'Running only delays the sermon. It is a long one. I have time.',
        'You cannot skip the service. Everyone attends. Eventually.',
      ],
      beaten: [
        'Well done. Lay me to rest properly. Slowly, and with the lights off.',
        'You win. I have said worse things to better pilots. Not many.',
        'I fall. Another will say the words. They are in the same book.',
      ],
    } },
  { id: 'needle', name: 'Pim Arkwright', callsign: 'Needle', faction: 'sable', portrait: 26, ship: 'wasp',
    oneLine: 'A Sable skirmisher who will bargain over the price of your life, and is annoyingly fair about it.',
    patrols: ['sable', 'combine', 'independent'],
    lines: {
      first: [
        'Needle, Sable. Let us talk price. Everything is for sale, including this conversation.',
        'Cargo or life, you choose. I do favour a clean transaction.',
        'Hello. I have an offer, and it is the last one. Probably.',
      ],
      spared: [
        'You let me go. Name your price. I like a favour I can pay off.',
        'Spared, so we are square, no? Or I owe you. I will take the second.',
        'That was decent of you. I will offer you a better rate next time.',
      ],
      killedAlly: [
        'One of mine, gone. There is no price for that. I am only telling you so you know.',
        'You cost me a partner. I do not bargain over that. I collect.',
      ],
      robbed: [
        'You took my goods. I will settle for a fair counter-offer, preferably now.',
        'Stolen cargo. I appreciate the craft. I would like it back, with interest.',
        'Cheeky. A good thief is half a business partner. Name your terms.',
      ],
      helped: [
        'You helped. That has a value, and I always pay my debts. Eventually.',
        'Kind. I like kind. Kind is easy to price. What did it cost you?',
        'Favour accepted. I will offer you a rate on whatever you want next.',
      ],
      fled: [
        'You ran without a counter-offer. Impolite. We can still deal.',
        'No deal, no payment, no hurry. I will catch you at the next port.',
        'Fine. Walk away. I will have a new price by the time you land.',
      ],
      beaten: [
        'You beat me. Good deal for you. I will need a smaller price next time.',
        'I lost, you won. Let us call it market forces and shake on it.',
        'Down a ship. Up a lesson. I will invoice the lesson to you.',
      ],
    } },
  { id: 'fathom', name: 'Brenna Tull', callsign: 'Fathom', faction: 'drift', portrait: 27, ship: 'windjammer',
    oneLine: 'A Driftborn runner who knows every unlit lane, and counts anyone she can race as a friend.',
    patrols: ['drift', 'freehold', 'independent'],
    lines: {
      first: [
        'Fathom, Drift runner. You are on my lane. Not a complaint, only a note.',
        'Nice hull. Does it do corners? I only ask because I do.',
        'I know a faster route. Follow me or do not. I will be waiting at the end.',
      ],
      spared: [
        'You let me fly on. That is a story the clan will hear. It is a good one.',
        'I owe you a lane. My own, which I never share. Think about that.',
        'Spared. Thank you. I am going to be insufferable about it.',
      ],
      killedAlly: [
        'You killed a runner of the clan. We have long memories and short tempers.',
        'That was my cousin. Kin do not forget. Neither do I.',
      ],
      robbed: [
        'You took my cargo. In the Drift that is a long story and it ends badly.',
        'Hold lifted. Fine. I know where you sleep, and also your lane.',
        'You took from a runner. The clan will want a word. I will deliver it.',
      ],
      helped: [
        'You helped me. The clan does not forget. Mother Oyelaran will hear it.',
        'Good of you. You can ride my lane any time. Do not tell anyone.',
        'You are family-adjacent now. It is a heavy word. Wear it well.',
      ],
      fled: [
        'You ran. Quick. But I know the lanes you did not take.',
        'Lost you in the dust. I will find you again. I always do.',
        'Running is fine. Hiding is harder. We are the people who hide for a living.',
      ],
      beaten: [
        'You flew better. I will say so in the clan hall. Quietly.',
        'Beat me fair. Next race the lane is mine. I know all its corners.',
        'That was a good fight. A bad ending for me. I will fix the ending.',
      ],
    } },
  { id: 'gloss', name: 'Citrine Auberon', callsign: 'Gloss', faction: 'aurelian', portrait: 28, ship: 'carrack',
    oneLine: 'An Aurelian merchant captain who treats every encounter as a performance, and herself as the headline.',
    patrols: ['aurelian', 'combine', 'korvane'],
    lines: {
      first: [
        'Gloss, Aurelian. Please admire the hull. It cost more than your ship, sweetheart.',
        'Another trader. How quaint. I trust you will keep the dust off my paint.',
        'You are in my frame. Be a dear and move your ship.',
      ],
      spared: [
        'You let me go. How sweet. I will tell the story as though I planned it.',
        'Spared. Charming. I shall tell everyone, and your part will be small.',
        'You have style. I may let you borrow some of it.',
      ],
      killedAlly: [
        'You destroyed one of my crew. I shall never forgive the lighting.',
        'That was a friend, a good one. I will see you in the finale.',
      ],
      robbed: [
        'You took from me! My own cargo! The nerve is almost admirable.',
        'My hold is lighter and my mood is darker. Return it, sweetheart.',
        'Thief. I do not usually name them. You, I will.',
      ],
      helped: [
        'You helped me, darling. I will see you are mentioned, briefly, in my memoirs.',
        'How thoughtful. I shall return the favour, in a very visible way.',
        'You are a friend. A tolerable one. Do not make it a habit.',
      ],
      fled: [
        'You ran from me. I take that personally, and in public.',
        'Leaving before the curtain is simply rude. Come back, bow.',
        'Dear, you cannot flee the audience. It follows you.',
      ],
      beaten: [
        'You bested me. Marvellous. I am updating my biography and your role in it.',
        'I lose, darling, but I lose in style. Keep up.',
        'A fine fight. A poor ending. The next one will be better written.',
      ],
    } },
  { id: 'spark', name: 'Lio Farran', callsign: 'Spark', faction: 'cinder', portrait: 29, ship: 'ember',
    oneLine: 'A young Cinder Front raider who is loud, quick and fighting for a cause he can recite but not yet defend.',
    patrols: ['cinder', 'rimward', 'stellan'],
    lines: {
      first: [
        'Spark, Cinder Front! Power down, drop your cargo, and let us do this the easy way!',
        'You are in Front space. That makes you the problem. I am the solution.',
        'I have never done this before. Hands up. I mean it. I am fine.',
      ],
      spared: [
        'You let me live. The Front says never to thank the enemy. Thanks anyway.',
        'I will not forget it. I will probably still shoot at you. But I will remember.',
        'Spared? Why? I am a fan of the cause, not of dying.',
      ],
      killedAlly: [
        'You killed my cell leader. The Front will hear. I will make sure of it.',
        'Everyone I came with, gone. You did that. I am not going to be quiet.',
      ],
      robbed: [
        'You took our supplies! The Front is poor. That was a month of food!',
        'Give it back. Please. I will say please again. I am not above it.',
        'We needed that cargo. You do not even know what it was, do you?',
      ],
      helped: [
        'You helped the Front! Nobody does. I am telling everyone. They will not believe me.',
        'Thanks. Honestly. I will keep it between us. Mostly.',
        'You are kind. The cause could use more of that. Do not tell my officer.',
      ],
      fled: [
        'You ran! Ha. The Front is fast too. Slightly slower. But eager.',
        'Come back! I had a speech! It was decent!',
        'Running only gives us time to practise. I am getting better, I swear.',
      ],
      beaten: [
        'You beat me. Fine. I am learning. Notes taken. Watch your back.',
        'I lost. The Front will still win, eventually. I just will not be there.',
        'Next time I will not shout so much. Probably. We will see.',
      ],
    } },
  { id: 'maw', name: 'Hesper Dunn', callsign: 'Maw', faction: 'gravewind', portrait: 30, ship: 'ravager',
    oneLine: 'A Gravewind corsair who laughs through every boarding, and means all of it.',
    patrols: ['gravewind', 'redwake', 'rimward'],
    lines: {
      first: [
        'Ha! Maw, Gravewind. Bring your cargo and your best joke. I will take both.',
        'Look at you! Little ship, big hold. This will be fun for exactly one of us.',
        'Open wide. I am only teasing. Mostly.',
      ],
      spared: [
        'You let me go! Ha! Brilliant. I will be telling that story with the ending changed.',
        'Spared, am I? Kind. Stupid. Funny. I like it.',
        'I should laugh. I am laughing. I am also keeping count.',
      ],
      killedAlly: [
        'You killed my crew. Ha. Hah. No, that is not funny. It is the first time.',
        'One of mine, gone. I am not laughing. Remember that, it is rare.',
      ],
      robbed: [
        'You robbed me! Me! Ha! I will pay you back with a hull full of regret.',
        'Cheeky! I admire thieves. I also eat them.',
        'You took my loot? I laugh. I laugh. Then I come for it.',
      ],
      helped: [
        'You helped me! Ha! What a weird little pilot. I may keep you.',
        'Kind of you. The crew is baffled. So am I. Come aboard for a drink?',
        'Thanks! I do not say that. It tasted odd. Do it again.',
      ],
      fled: [
        'You ran! Ha! Run again, it is better when you run.',
        'Gone like smoke! I love a good chase. I will find you.',
        'You left me laughing. Hah. We will pick it up next jump.',
      ],
      beaten: [
        'You beat me! Ha! Bravo, little one. I will be out of hull soon but not out of jokes.',
        'Down, but still laughing. You are the best joke I have had all year.',
        'A good one. Burn me down. I will tell the crew it was an honour.',
      ],
    } },
];
