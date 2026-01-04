const { parseFastLocalPlan, canonicalizeHumanPrompt, parseFastLocalPlan: parse } = require('./src/utils/localPlanParser');

const prompt = `i need to get serious about job hunting(create a thread called job hunting). work on CV, LinkedIn, Portfolio, Outreach, Interviews, Admin. For CV, i need to rewrite summary and Add 3 quantified achievements, Tailor CV by 23 December 2pm, and Export PDF. at LinkedIn,i need to add Update headline, Rewrite About section, Add 2 projects, and Turn on “Open to work”. for Portfolio, add Clean GitHub README to the list, then for it add *Add install(this is quite special case to be honest add add x, so we forget this one for now*) usage examples, and I already did the usage examples so mark that completed. Also add Record a 45 second demo video on 26 December 6pm. Under Outreach, add Make a list of 20 companies, Message 5 recruiters on 22 December 11am, and Follow up next Monday 9am. Under Interviews, add Mock interview on 24 December 7pm and Salary negotiation notes. Under Admin, add Cancel unused subscriptions and Check dentist booking. Actually, change Mock interview to 25 December 6pm. That’s it.`;

const canon = canonicalizeHumanPrompt(prompt);
console.log('CANONICAL:\n', canon);

const actions = parse(canon);
console.log('\nACTIONS count:', actions?.length);
console.log(actions?.slice(0,12));
