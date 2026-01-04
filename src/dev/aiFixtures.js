// src/dev/aiFixtures.js
  // Offline fixtures for CRUD tests. Used when globalThis.__AI_FIXTURES__ !== false.
  //
  // Each case includes:
  // - name
  // - prompt: the user's messy natural language
  // - expect: minimal expectations about the resulting tree (titles + some dates/completions)
  // - ai: the "AI instructions" string we feed into applyAIMagicEdit()

  // NOTE: These fixtures assume your existing "Barcelona-style" instruction format:
  // add_thread / add_subtask / rename / delete / complete / set_target / set_complete_by etc.

  export const TEST_PROMPTS = [
    {
      name: "Holiday Barcelona (baseline regression)",
      prompt:
        "I want to plan a holiday. Let’s call it “Holiday Barcelona”. First add some things under it: Flights on thursday 25 january 6pm, Hotel by 24january 2pm, Packing by 3pm today, Budget, Things to do. Under Flights, add Compare prices, Book flights for next thursday when i get paid, and Check baggage rules. Under Hotel, add Pick area, Shortlist places, and Book hotel(26 january sometime). Actually, under Shortlist places, add Check reviews and Check distance to metro. Oh, rename Pick area to Pick neighborhood. Under Packing, add Passport by 25 december, Clothes, Toiletries Chargers. Under Budget, add Food, Transport, Activities, Emergency cash. Actually delete Emergency cash, I don’t think I need that. Passport is already done, so mark Passport as completed. Oh, also rename Compare prices to Compare flight times. I already checked reviews, so mark Check reviews as completed. Under Things to do, add Sagrada Familia, Beach day, and Food spots. Under Food spots, add Find tapas place and Save 3 cafes. Actually delete Beach day. and change passport for 1st january 3pm. That’s it for now.",
      // We only assert "shape" and that passport ends up with a target/complete-by around Jan 1 3pm (local parsing).
      expect: {
        mustHave: ["Holiday Barcelona", "Flights", "Hotel", "Packing", "Budget", "Things to do", "Passport"],
        mustNotHave: ["Emergency cash", "Beach day"],
        completed: ["Passport", "Check reviews"],
      },
      // Minimal offline AI instruction. Your real model will produce a longer one,
      // but this keeps the CRUD pipe testable.
      ai: `
add_thread execution "Holiday Barcelona"
add_subtask execution "Holiday Barcelona" "Flights" complete_by "next thursday 6pm"
add_subtask execution "Holiday Barcelona" "Hotel" complete_by "24 january 2pm"
add_subtask execution "Holiday Barcelona" "Packing" complete_by "today 3pm"
add_subtask execution "Holiday Barcelona" "Budget"
add_subtask execution "Holiday Barcelona" "Things to do"
add_subtask execution "Holiday Barcelona > Flights" "Compare prices"
rename execution "Holiday Barcelona > Flights > Compare prices" "Compare flight times"
add_subtask execution "Holiday Barcelona > Flights" "Book flights" target_date "next thursday"
add_subtask execution "Holiday Barcelona > Flights" "Check baggage rules"
add_subtask execution "Holiday Barcelona > Hotel" "Pick area"
rename execution "Holiday Barcelona > Hotel > Pick area" "Pick neighborhood"
add_subtask execution "Holiday Barcelona > Hotel" "Shortlist places"
add_subtask execution "Holiday Barcelona > Hotel > Shortlist places" "Check reviews"
complete execution "Holiday Barcelona > Hotel > Shortlist places > Check reviews"
add_subtask execution "Holiday Barcelona > Hotel > Shortlist places" "Check distance to metro"
add_subtask execution "Holiday Barcelona > Hotel" "Book hotel" target_date "26 january"
add_subtask execution "Holiday Barcelona > Packing" "Passport" complete_by "25 december"
complete execution "Holiday Barcelona > Packing > Passport"
set_complete_by execution "Holiday Barcelona > Packing > Passport" "1 january 3pm"
add_subtask execution "Holiday Barcelona > Packing" "Clothes"
add_subtask execution "Holiday Barcelona > Packing" "Toiletries Chargers"
add_subtask execution "Holiday Barcelona > Budget" "Food"
add_subtask execution "Holiday Barcelona > Budget" "Transport"
add_subtask execution "Holiday Barcelona > Budget" "Activities"
add_subtask execution "Holiday Barcelona > Budget" "Emergency cash"
delete execution "Holiday Barcelona > Budget > Emergency cash"
add_subtask execution "Holiday Barcelona > Things to do" "Sagrada Familia"
add_subtask execution "Holiday Barcelona > Things to do" "Beach day"
delete execution "Holiday Barcelona > Things to do > Beach day"
add_subtask execution "Holiday Barcelona > Things to do" "Food spots"
add_subtask execution "Holiday Barcelona > Things to do > Food spots" "Find tapas place"
add_subtask execution "Holiday Barcelona > Things to do > Food spots" "Save 3 cafes"
      `.trim(),
    },

    {
      name: "Job hunting (messy human prompt)",
      prompt:
        "need to get serious about job hunting(create a thread called job hunting). work on CV, LinkedIn, Portfolio, Outreach, Interviews, Admin. For CV, i need to rewrite summary and Add 3 quantified achievements, Tailor CV by 23 December 2pm, and Export PDF. at LinkedIn,i need to add Update headline, Rewrite About section, Add 2 projects, and Turn on “Open to work”. for Portfolio, add Clean GitHub README to the list, then for it add usage examples, and I already did the usage examples so mark that completed. Also add Record a 45 second demo video on 26 December 6pm. Under Outreach, add Make a list of 20 companies, Message 5 recruiters on 22 December 11am, and Follow up next Monday 9am. Under Interviews, add Mock interview on 24 December 7pm and Salary negotiation notes. Under Admin, add Cancel unused subscriptions and Check dentist booking. Actually, change Mock interview to 25 December 6pm. That’s it.",
      expect: {
        mustHave: ["job hunting", "CV", "LinkedIn", "Portfolio", "Outreach", "Interviews", "Admin"],
        mustNotHave: ["then", "so we forget this one"],
        completed: ["usage examples"],
      },
      ai: `
add_thread execution "job hunting"
add_subtask execution "job hunting" "CV"
add_subtask execution "job hunting" "LinkedIn"
add_subtask execution "job hunting" "Portfolio"
add_subtask execution "job hunting" "Outreach"
add_subtask execution "job hunting" "Interviews"
add_subtask execution "job hunting" "Admin"

add_subtask execution "job hunting > CV" "Rewrite summary"
add_subtask execution "job hunting > CV" "Add 3 quantified achievements"
add_subtask execution "job hunting > CV" "Tailor CV" complete_by "23 december 2pm"
add_subtask execution "job hunting > CV" "Export PDF"

add_subtask execution "job hunting > LinkedIn" "Update headline"
add_subtask execution "job hunting > LinkedIn" "Rewrite About section"
add_subtask execution "job hunting > LinkedIn" "Add 2 projects"
add_subtask execution "job hunting > LinkedIn" "Turn on Open to work"

add_subtask execution "job hunting > Portfolio" "Clean GitHub README"
add_subtask execution "job hunting > Portfolio" "usage examples"
complete execution "job hunting > Portfolio > usage examples"
add_subtask execution "job hunting > Portfolio" "Record a 45 second demo video" complete_by "26 december 6pm"

add_subtask execution "job hunting > Outreach" "Make a list of 20 companies"
add_subtask execution "job hunting > Outreach" "Message 5 recruiters" complete_by "22 december 11am"
add_subtask execution "job hunting > Outreach" "Follow up" complete_by "next monday 9am"

add_subtask execution "job hunting > Interviews" "Mock interview" complete_by "24 december 7pm"
add_subtask execution "job hunting > Interviews" "Salary negotiation notes"
set_complete_by execution "job hunting > Interviews > Mock interview" "25 december 6pm"

add_subtask execution "job hunting > Admin" "Cancel unused subscriptions"
add_subtask execution "job hunting > Admin" "Check dentist booking"
      `.trim(),
    },

    // 8 more prompts for coverage
    {
      name: "Life admin: bills + GP + docs",
      prompt:
        "make a thread called life admin. add Rent, Council tax, GP stuff, and Paperwork. rent is due by 1st of next month 10am, council tax by next friday. under GP stuff add call the practice, chase blood results, and book ear appointment. under paperwork add scan passport, print bank statements, and upload everything to the uni portal. i already called the practice so mark that done. actually delete print bank statements, i can do pdf.",
      expect: { mustHave: ["life admin","Rent","Council tax","GP stuff","Paperwork"], mustNotHave: ["print bank statements"], completed:["call the practice"] },
      ai: `
add_thread execution "life admin"
add_subtask execution "life admin" "Rent" complete_by "1st of next month 10am"
add_subtask execution "life admin" "Council tax" complete_by "next friday"
add_subtask execution "life admin" "GP stuff"
add_subtask execution "life admin" "Paperwork"
add_subtask execution "life admin > GP stuff" "call the practice"
complete execution "life admin > GP stuff > call the practice"
add_subtask execution "life admin > GP stuff" "chase blood results"
add_subtask execution "life admin > GP stuff" "book ear appointment"
add_subtask execution "life admin > Paperwork" "scan passport"
add_subtask execution "life admin > Paperwork" "print bank statements"
delete execution "life admin > Paperwork > print bank statements"
add_subtask execution "life admin > Paperwork" "upload everything to the uni portal"
      `.trim(),
    },

    {
      name: "Client website sprint",
      prompt:
        "new thread: client website. under it add kickoff call tomorrow 4pm, design, copy, build, launch. under design add moodboard and 2 homepage drafts. under build add setup hosting, build pages, contact form. under launch add qa pass and go live next tuesday 9am. i already made the moodboard so mark it completed. rename qa pass to QA checklist.",
      expect: { mustHave:["client website","kickoff call","design","copy","build","launch","moodboard","QA checklist"], completed:["moodboard"] },
      ai: `
add_thread execution "client website"
add_subtask execution "client website" "kickoff call" complete_by "tomorrow 4pm"
add_subtask execution "client website" "design"
add_subtask execution "client website" "copy"
add_subtask execution "client website" "build"
add_subtask execution "client website" "launch"
add_subtask execution "client website > design" "moodboard"
complete execution "client website > design > moodboard"
add_subtask execution "client website > design" "2 homepage drafts"
add_subtask execution "client website > build" "setup hosting"
add_subtask execution "client website > build" "build pages"
add_subtask execution "client website > build" "contact form"
add_subtask execution "client website > launch" "qa pass"
rename execution "client website > launch > qa pass" "QA checklist"
add_subtask execution "client website > launch" "go live" complete_by "next tuesday 9am"
      `.trim(),
    },

    {
      name: "Boxing week plan",
      prompt:
        "make a thread called boxing week. add monday boxing 7pm, wednesday boxing 7pm, one long walk on tuesday, and a rest day thursday. under monday boxing add wraps, water, and 10 min skipping. under wednesday add shadowboxing and bag rounds. actually change monday boxing to 6pm not 7.",
      expect: { mustHave:["boxing week","monday boxing","wednesday boxing","rest day thursday"], mustNotHave:[], completed:[] },
      ai: `
add_thread execution "boxing week"
add_subtask execution "boxing week" "monday boxing" complete_by "monday 7pm"
add_subtask execution "boxing week" "wednesday boxing" complete_by "wednesday 7pm"
add_subtask execution "boxing week" "long walk tuesday"
add_subtask execution "boxing week" "rest day thursday"
add_subtask execution "boxing week > monday boxing" "wraps"
add_subtask execution "boxing week > monday boxing" "water"
add_subtask execution "boxing week > monday boxing" "10 min skipping"
add_subtask execution "boxing week > wednesday boxing" "shadowboxing"
add_subtask execution "boxing week > wednesday boxing" "bag rounds"
set_complete_by execution "boxing week > monday boxing" "monday 6pm"
      `.trim(),
    },

    {
      name: "Kitchen reset",
      prompt:
        "thread: kitchen reset. add clean fridge, bin run, dishes, shopping. under shopping add eggs, chicken, yogurt, milk. i already did dishes so mark it done. delete bin run actually, i'll do it tomorrow with the big bags. and rename clean fridge to fridge wipe.",
      expect: { mustHave:["kitchen reset","fridge wipe","shopping","eggs"], mustNotHave:["bin run"], completed:["dishes"] },
      ai: `
add_thread execution "kitchen reset"
add_subtask execution "kitchen reset" "clean fridge"
rename execution "kitchen reset > clean fridge" "fridge wipe"
add_subtask execution "kitchen reset" "bin run"
delete execution "kitchen reset > bin run"
add_subtask execution "kitchen reset" "dishes"
complete execution "kitchen reset > dishes"
add_subtask execution "kitchen reset" "shopping"
add_subtask execution "kitchen reset > shopping" "eggs"
add_subtask execution "kitchen reset > shopping" "chicken"
add_subtask execution "kitchen reset > shopping" "yogurt"
add_subtask execution "kitchen reset > shopping" "milk"
      `.trim(),
    },

    {
      name: "Dissertation sprint",
      prompt:
        "i need a dissertation sprint thread. add literature review, methodology, analysis, and final edits. under analysis add thematic coding and charts. set final edits for sunday 5pm. i already finished methodology so mark it completed. also rename charts to figures.",
      expect: { mustHave:["dissertation sprint","literature review","methodology","analysis","final edits","figures"], completed:["methodology"] },
      ai: `
add_thread execution "dissertation sprint"
add_subtask execution "dissertation sprint" "literature review"
add_subtask execution "dissertation sprint" "methodology"
complete execution "dissertation sprint > methodology"
add_subtask execution "dissertation sprint" "analysis"
add_subtask execution "dissertation sprint" "final edits" complete_by "sunday 5pm"
add_subtask execution "dissertation sprint > analysis" "thematic coding"
add_subtask execution "dissertation sprint > analysis" "charts"
rename execution "dissertation sprint > analysis > charts" "figures"
      `.trim(),
    },

    {
      name: "Phone detox weekend",
      prompt:
        "make a thread called phone detox weekend. add delete distracting apps, set screen time limit, plan 2 offline activities, and tell friends i'm off socials. plan 2 offline activities should have: long walk and read a book. and i already set screen time limit so mark that complete.",
      expect: { mustHave:["phone detox weekend","delete distracting apps","plan 2 offline activities","long walk","read a book"], completed:["set screen time limit"] },
      ai: `
add_thread execution "phone detox weekend"
add_subtask execution "phone detox weekend" "delete distracting apps"
add_subtask execution "phone detox weekend" "set screen time limit"
complete execution "phone detox weekend > set screen time limit"
add_subtask execution "phone detox weekend" "plan 2 offline activities"
add_subtask execution "phone detox weekend > plan 2 offline activities" "long walk"
add_subtask execution "phone detox weekend > plan 2 offline activities" "read a book"
add_subtask execution "phone detox weekend" "tell friends i'm off socials"
      `.trim(),
    },

    {
      name: "Boat electrics (simple)",
      prompt:
        "thread called boat electrics. add check battery bank, test inverter, and tidy wiring. under tidy wiring add label cables and buy zip ties. buy zip ties by tomorrow 1pm.",
      expect: { mustHave:["boat electrics","tidy wiring","buy zip ties"], completed:[] },
      ai: `
add_thread execution "boat electrics"
add_subtask execution "boat electrics" "check battery bank"
add_subtask execution "boat electrics" "test inverter"
add_subtask execution "boat electrics" "tidy wiring"
add_subtask execution "boat electrics > tidy wiring" "label cables"
add_subtask execution "boat electrics > tidy wiring" "buy zip ties" complete_by "tomorrow 1pm"
      `.trim(),
    },
  ];
