// Boss phase 3 dialogue bank (12 scenarios) and fallback boss taunts (pure data).

export const BOSS_DIALOGUES = [
  {
    id: 'd01',
    taunt: 'Why do you still fight when silence is so peaceful?',
    tauntZh: '既然沉默如此寧靜，你為何還要繼續戰鬥？',
    tauntVi: 'Nếu sự im lặng yên bình đến vậy, sao ngươi vẫn tiếp tục chiến đấu?',
    options: [
      'Because words give people courage and hope.',
      'I bought three apples at the market yesterday.',
      'The weather is sunny and I forgot my umbrella.',
    ],
    answer: 'Because words give people courage and hope.',
  },
  {
    id: 'd02',
    taunt: 'How did an F-rank rookie reach my tower?',
    tauntZh: '一名 F 級新人怎麼會來到我的高塔？',
    tauntVi: 'Làm sao một tân binh hạng F lại leo được tới tòa tháp của ta?',
    options: [
      'I practiced every single day and never gave up.',
      'My shoes are blue and very comfortable.',
      'Please tell me what time the train arrives.',
    ],
    answer: 'I practiced every single day and never gave up.',
  },
  {
    id: 'd03',
    taunt: 'Are you afraid of forgetting your spells in the dark?',
    tauntZh: '你不怕在黑暗中忘記自己的咒語嗎？',
    tauntVi: 'Ngươi không sợ quên hết câu chú của mình trong bóng tối sao?',
    options: [
      'Not at all, I have learned them by heart.',
      'Yes, I would like a cup of hot tea.',
      'The library closes at nine every Friday.',
    ],
    answer: 'Not at all, I have learned them by heart.',
  },
  {
    id: 'd04',
    taunt: 'Do you truly believe one voice can break my barrier?',
    tauntZh: '你真的相信單憑一道聲音就能擊碎我的結界嗎？',
    tauntVi: 'Ngươi thật sự tin chỉ một giọng nói có thể phá vỡ kết giới của ta sao?',
    options: [
      'Yes, the right words are stronger than any wall.',
      'No, the bridge is only two minutes away.',
      'I usually eat breakfast before going to class.',
    ],
    answer: 'Yes, the right words are stronger than any wall.',
  },
  {
    id: 'd05',
    taunt: 'Give up now, and I will let you return to the village!',
    tauntZh: '現在投降，我就放你回到村莊！',
    tauntVi: 'Đầu hàng ngay đi, ta sẽ tha cho ngươi trở về làng!',
    options: [
      'Never! I came here to protect everyone.',
      'Thank you, the soup tastes really delicious.',
      'Excuse me, where is the nearest post office?',
    ],
    answer: 'Never! I came here to protect everyone.',
  },
  {
    id: 'd06',
    taunt: 'What makes you think you can defeat me today?',
    tauntZh: '你憑什麼認為今天能打敗我？',
    tauntVi: 'Điều gì khiến ngươi nghĩ hôm nay có thể đánh bại ta?',
    options: [
      'Every mistake I made has taught me how to win.',
      'I prefer reading books on rainy afternoons.',
      'There are seven days in a single week.',
    ],
    answer: 'Every mistake I made has taught me how to win.',
  },
  {
    id: 'd07',
    taunt: 'Your hands are shaking. Are you ready to surrender?',
    tauntZh: '你的雙手在發抖。你準備好投降了嗎？',
    tauntVi: 'Tay ngươi đang run kìa. Ngươi sẵn sàng đầu hàng chưa?',
    options: [
      'I am not surrendering; I am just getting started!',
      'Sure, let us meet outside the bakery at noon.',
      'My notebook has fifty blank pages left.',
    ],
    answer: 'I am not surrendering; I am just getting started!',
  },
  {
    id: 'd08',
    taunt: 'Who taught you to speak with such sharp power?',
    tauntZh: '是誰教會你說出如此銳利的力量？',
    tauntVi: 'Ai đã dạy ngươi nói ra những lời sắc bén đến thế?',
    options: [
      'My mentor at the guild guided me along the way.',
      'The concert tickets were sold out last night.',
      'Could you please open the window a little bit?',
    ],
    answer: 'My mentor at the guild guided me along the way.',
  },
  {
    id: 'd09',
    taunt: 'What will you do once this battle is finally over?',
    tauntZh: '這場戰鬥終於結束後，你打算做什麼？',
    tauntVi: 'Sau khi trận chiến này kết thúc, ngươi định làm gì?',
    options: [
      'I will return to the village and share what I learned.',
      'The lantern was made of wood and paper.',
      'I forgot to bring my umbrella this morning.',
    ],
    answer: 'I will return to the village and share what I learned.',
  },
  {
    id: 'd10',
    taunt: 'Words are fragile! Why do you trust them so much?',
    tauntZh: '文字如此脆弱！你為何如此信任它們？',
    tauntVi: 'Ngôn từ thật mong manh! Sao ngươi lại tin tưởng chúng đến thế?',
    options: [
      'Because clear words connect people and dispel fear.',
      'The river flows past the southern forest.',
      'I walked my dog around the park after dinner.',
    ],
    answer: 'Because clear words connect people and dispel fear.',
  },
  {
    id: 'd11',
    taunt: 'Have you even noticed how weak your attacks are?',
    tauntZh: '你難道沒發現自己的攻擊有多微弱嗎？',
    tauntVi: 'Ngươi không nhận ra đòn tấn công của mình yếu ớt thế nào sao?',
    options: [
      'Watch closely—my next spell will break your shield!',
      'Yes, I finished my homework before sunset.',
      'That green coat looks nice on the shelf.',
    ],
    answer: 'Watch closely—my next spell will break your shield!',
  },
  {
    id: 'd12',
    taunt: 'This is your last chance. Step aside or fall!',
    tauntZh: '這是你最後的機會。退開，否則倒下！',
    tauntVi: 'Đây là cơ hội cuối cùng của ngươi. Tránh ra hoặc gục ngã!',
    options: [
      'I will stand my ground and finish this fight!',
      'Sorry, I think you dialed the wrong number.',
      'The apples are fresher than the oranges today.',
    ],
    answer: 'I will stand my ground and finish this fight!',
  },
];

export const BOSS_TAUNTS = BOSS_DIALOGUES.map((entry) => entry.taunt);
