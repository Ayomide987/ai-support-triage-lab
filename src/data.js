'use strict';
/*
 * Synthetic data only. Every ticket, customer and company below is invented
 * for this lab. No real support conversation is reproduced.
 */

const INTENTS = ['billing', 'bug', 'how-to', 'account', 'complaint', 'sales'];

/* Training examples for the TF-IDF centroid classifier (12 per intent). */
const TRAINING = [
  // billing
  ['billing', 'I was charged twice for my subscription this month, please refund the duplicate payment'],
  ['billing', 'My card was declined but the invoice still shows paid, can you check the payment'],
  ['billing', 'Please send a copy of last month invoice and receipt for accounting'],
  ['billing', 'The renewal price increased without notice and my billing amount is higher'],
  ['billing', 'I cancelled before renewal but was still charged, I need a refund'],
  ['billing', 'How do I update the credit card used for payments on my plan'],
  ['billing', 'VAT was added to the invoice twice, the tax total looks wrong'],
  ['billing', 'Payment failed and my subscription was downgraded, please retry the charge'],
  ['billing', 'Can I get a pro-rated refund after downgrading my plan mid cycle'],
  ['billing', 'The invoice shows a charge for seats we removed last month'],
  ['billing', 'My bank shows a pending charge from you but no receipt arrived'],
  ['billing', 'Please change our billing email so invoices go to finance'],

  // bug
  ['bug', 'The export button crashes the page every time I click it, error 500'],
  ['bug', 'The app freezes when uploading a file larger than two megabytes'],
  ['bug', 'Charts are not loading since yesterday, the dashboard shows a blank screen'],
  ['bug', 'Saving a report fails with a server error and my changes are lost'],
  ['bug', 'The mobile app closes immediately after login on Android'],
  ['bug', 'Search results show deleted items, the index seems broken'],
  ['bug', 'Notifications stopped working, no emails arrive when a task is assigned'],
  ['bug', 'The page loads forever and times out when I open settings'],
  ['bug', 'Duplicate rows appear in the table after refreshing the page'],
  ['bug', 'The calendar shows the wrong dates, events shifted by one day'],
  ['bug', 'Uploading a CSV gives an error about column format even though it is correct'],
  ['bug', 'Buttons overlap on small screens and the menu is unusable'],

  // how-to
  ['how-to', 'How do I invite a teammate to my workspace'],
  ['how-to', 'Where can I find the setting to change the default timezone'],
  ['how-to', 'How do I export my data to a spreadsheet'],
  ['how-to', 'Can you show me how to set up automatic weekly reports'],
  ['how-to', 'How do I create a custom field for projects'],
  ['how-to', 'What is the best way to organise tasks by client'],
  ['how-to', 'How can I connect my calendar so deadlines sync automatically'],
  ['how-to', 'Where do I turn on two factor authentication for my team'],
  ['how-to', 'How do I archive old projects without deleting them'],
  ['how-to', 'Can I duplicate a template and reuse it for new clients'],
  ['how-to', 'How do I set permissions so guests can only view reports'],
  ['how-to', 'Where is the option to change the language of the interface'],

  // account
  ['account', 'I cannot log in, the password reset email never arrives'],
  ['account', 'Please delete my account and all my personal data'],
  ['account', 'I need to change the email address on my account'],
  ['account', 'My account was locked after too many login attempts'],
  ['account', 'How do I transfer ownership of the workspace to another admin'],
  ['account', 'I lost my authenticator phone and cannot pass two factor verification'],
  ['account', 'Please remove a former employee from our account immediately'],
  ['account', 'I signed up with the wrong email and need to merge two accounts'],
  ['account', 'My session keeps logging me out every few minutes'],
  ['account', 'Can you reactivate my deactivated account'],
  ['account', 'I need to update my profile name and company details'],
  ['account', 'Someone else may have accessed my account, please secure it'],

  // complaint
  ['complaint', 'This is unacceptable, support has ignored my messages for a week'],
  ['complaint', 'I am very disappointed with the service, nothing works as promised'],
  ['complaint', 'Your team was rude on the call and I want to escalate this complaint'],
  ['complaint', 'We are considering cancelling because of repeated poor support'],
  ['complaint', 'The promised feature still has not arrived, this is frustrating'],
  ['complaint', 'I feel misled by the sales promises, the product does not do what was claimed'],
  ['complaint', 'This is the third time I am reporting the same problem, terrible experience'],
  ['complaint', 'I want a manager to review how badly this was handled'],
  ['complaint', 'Your response time is awful and our business is suffering'],
  ['complaint', 'I am angry that the price changed with no warning to loyal customers'],
  ['complaint', 'The onboarding was a waste of money, nobody helped us get started'],
  ['complaint', 'I will leave a negative review unless someone takes this seriously'],

  // sales
  ['sales', 'We are evaluating tools for a team of fifty, can we book a demo'],
  ['sales', 'What discount can you offer for annual billing for a large team'],
  ['sales', 'Do you offer enterprise pricing with single sign on and audit logs'],
  ['sales', 'I would like a quote for two hundred seats with onboarding'],
  ['sales', 'Can your team run a pilot for our department before we buy'],
  ['sales', 'We are comparing you with a competitor, what makes your product better'],
  ['sales', 'Is there a nonprofit discount or education pricing available'],
  ['sales', 'We need procurement documents and a security questionnaire completed'],
  ['sales', 'Can we extend the trial while our finance team approves the purchase'],
  ['sales', 'What is included in the enterprise plan versus the business plan'],
  ['sales', 'Our company wants a custom contract with invoicing terms'],
  ['sales', 'Please connect me with sales about volume licensing'],
];

/* Held-out evaluation set (10 per intent = 60). Not used for training. */
const EVAL_SET = [
  ['billing', 'You charged my card twice this morning, refund one please'],
  ['billing', 'Where is the invoice for the annual plan we paid for'],
  ['billing', 'The payment went through but my plan still says free'],
  ['billing', 'Please refund the renewal, we cancelled last week'],
  ['billing', 'Our finance team needs receipts with the tax breakdown'],
  ['billing', 'The billing amount does not match the quoted price'],
  ['billing', 'My card expired and the subscription payment failed'],
  ['billing', 'Can we pay by bank transfer instead of card'],
  ['billing', 'There is an extra seat charge on this month bill'],
  ['billing', 'I need to update the card before the next charge date'],

  ['bug', 'Clicking save throws an error and nothing is stored'],
  ['bug', 'The dashboard graph is blank since the update'],
  ['bug', 'App crashes when I open the notifications tab'],
  ['bug', 'File uploads fail at ninety percent every time'],
  ['bug', 'The search filter returns wrong results for dates'],
  ['bug', 'Page freezes when scrolling the long table'],
  ['bug', 'Email alerts stopped arriving two days ago'],
  ['bug', 'The export file is empty even though data exists'],
  ['bug', 'Login page loops back after entering the code'],
  ['bug', 'Totals in the report do not add up correctly'],

  ['how-to', 'How do I add a new user to the project'],
  ['how-to', 'Where can I change notification preferences'],
  ['how-to', 'How do I schedule a report every Monday'],
  ['how-to', 'Can I import contacts from a spreadsheet, how'],
  ['how-to', 'How do I rename a workspace'],
  ['how-to', 'What is the way to share a dashboard with a client'],
  ['how-to', 'How can I set a reminder before a deadline'],
  ['how-to', 'Where is the archive button for finished tasks'],
  ['how-to', 'How do I enable dark mode'],
  ['how-to', 'Can you explain how roles and permissions work'],

  ['account', 'Password reset link says expired, I cannot get into my account'],
  ['account', 'Please close my account and erase my data'],
  ['account', 'I need admin access transferred to me, the owner left'],
  ['account', 'My login code is not accepted anymore'],
  ['account', 'Change my account email to my new work address'],
  ['account', 'I was removed from the workspace by mistake, restore my access'],
  ['account', 'Two factor codes stopped working after changing phones'],
  ['account', 'How do I deactivate a user who left the company'],
  ['account', 'My account shows another company name in the profile'],
  ['account', 'I think my account was hacked, help me secure it'],

  ['complaint', 'Nobody has replied in five days, this support is terrible'],
  ['complaint', 'I am fed up, every update breaks something else'],
  ['complaint', 'Escalate this to a manager, the handling was shameful'],
  ['complaint', 'We paid for premium support and get ignored, unacceptable'],
  ['complaint', 'The service keeps disappointing us month after month'],
  ['complaint', 'I regret buying this, the experience has been awful'],
  ['complaint', 'Your agent closed my ticket without solving anything, rude'],
  ['complaint', 'This delay is costing us clients, I am furious'],
  ['complaint', 'Promises were made and broken, I want an explanation'],
  ['complaint', 'Worst onboarding ever, we feel abandoned'],

  ['sales', 'Can we schedule a demo for our operations team'],
  ['sales', 'Send me pricing for one hundred users please'],
  ['sales', 'Do you have an enterprise plan with SSO'],
  ['sales', 'We want a quote with annual invoicing terms'],
  ['sales', 'Is a pilot programme available before purchase'],
  ['sales', 'What discounts exist for startups'],
  ['sales', 'Our procurement team needs your security documents'],
  ['sales', 'Can the trial be extended for evaluation'],
  ['sales', 'Compare the business and enterprise plans for us'],
  ['sales', 'We are choosing a vendor this quarter, talk to sales'],
];

/* Synthetic inbox shown in the UI. All names/companies invented. */
const INBOX = [
  { id: 'T-1001', customer: 'Adaeze O.', email: 'adaeze@brightpath.example', company: 'BrightPath Schools', plan: 'business', repeatContacts: 1, subject: 'Charged twice', body: 'Hello, I was charged twice for our subscription this morning. Please refund the duplicate payment urgently, finance is asking questions.', createdHoursAgo: 2 },
  { id: 'T-1002', customer: 'Tunde B.', email: 'tunde@kolo.example', company: 'Kolo Logistics', plan: 'enterprise', repeatContacts: 3, subject: 'Dashboard blank for all users', body: 'Urgent: the dashboard is blank for all users since the update. Charts not loading, error 500. Our whole team is blocked and cannot work.', createdHoursAgo: 0.5 },
  { id: 'T-1003', customer: 'Mariam S.', email: 'mariam@orewa.example', company: 'Orewa Skin', plan: 'free', repeatContacts: 0, subject: 'Invite teammate', body: 'Hi, how do I invite a teammate to my workspace and set view-only permissions?', createdHoursAgo: 5 },
  { id: 'T-1004', customer: 'Chidi N.', email: 'chidi@adun.example', company: 'Adun Spice Co.', plan: 'business', repeatContacts: 2, subject: 'Abeg dashboard no dey work', body: 'Abeg una dashboard no dey load since morning, e just blank. I don refresh tire, wetin dey happen? This thing dey affect our work o.', createdHoursAgo: 3 },
  { id: 'T-1005', customer: 'Funke A.', email: 'funke@zuri.example', company: 'Zuri Home Living', plan: 'business', repeatContacts: 4, subject: 'Ignored for a week', body: 'This is unacceptable. Support has ignored my messages for a week and I am very disappointed. Escalate this complaint to a manager immediately or we cancel.', createdHoursAgo: 26 },
  { id: 'T-1006', customer: 'Ibrahim M.', email: 'ibrahim@vantrek.example', company: 'Vantrek Logistics', plan: 'trial', repeatContacts: 0, subject: 'Demo for 80 seats', body: 'We are evaluating tools for a team of eighty. Can we book a demo and get enterprise pricing with SSO and audit logs?', createdHoursAgo: 8 },
  { id: 'T-1007', customer: 'Ngozi E.', email: 'ngozi@brightpath.example', company: 'BrightPath Schools', plan: 'business', repeatContacts: 1, subject: 'Locked out', body: 'I cannot log in and the password reset email never arrives. My account seems locked after too many attempts. Please help me regain access today.', createdHoursAgo: 1 },
  { id: 'T-1008', customer: 'Segun O.', email: 'segun@kolo.example', company: 'Kolo Logistics', plan: 'enterprise', repeatContacts: 0, subject: 'Invoice copy', body: 'Please send a copy of last month invoice and receipt with VAT breakdown for accounting.', createdHoursAgo: 12 },
  { id: 'T-1009', customer: 'Adaeze O.', email: 'adaeze@brightpath.example', company: 'BrightPath Schools', plan: 'business', repeatContacts: 2, subject: 'Duplicate charge again', body: 'Hello again, I was charged twice for our subscription this morning. Please refund the duplicate payment, finance is still asking.', createdHoursAgo: 1.5 },
  { id: 'T-1010', customer: 'Yetunde K.', email: 'yetunde@orewa.example', company: 'Orewa Skin', plan: 'free', repeatContacts: 0, subject: 'Export to spreadsheet', body: 'How do I export my data to a spreadsheet and schedule it weekly?', createdHoursAgo: 30 },
  { id: 'T-1011', customer: 'Olufemi D.', email: 'olufemi@adun.example', company: 'Adun Spice Co.', plan: 'business', repeatContacts: 1, subject: 'Delete my data', body: 'Please delete my account and all my personal data under data protection law. Confirm when erasure is complete.', createdHoursAgo: 6 },
  { id: 'T-1012', customer: 'Halima R.', email: 'halima@zuri.example', company: 'Zuri Home Living', plan: 'trial', repeatContacts: 0, subject: 'Trial extension', body: 'Can we extend the trial while finance approves the purchase? We need procurement documents too.', createdHoursAgo: 4 },
  { id: 'T-1013', customer: 'Emeka U.', email: 'emeka@vantrek.example', company: 'Vantrek Logistics', plan: 'enterprise', repeatContacts: 2, subject: 'Possible account compromise', body: 'Someone else may have accessed my account from another country. Please secure it and check login history immediately.', createdHoursAgo: 0.25 },
  { id: 'T-1014', customer: 'Bisi T.', email: 'bisi@brightpath.example', company: 'BrightPath Schools', plan: 'free', repeatContacts: 0, subject: 'Something is wrong', body: 'It is not working like before and I need help with it please.', createdHoursAgo: 9 },
];

const TEMPLATES = {
  billing: 'Hello {name}, thank you for writing about ticket {ticketId}. I have checked the billing record for {company} and will confirm the charge/refund status within {slaHours} hours. If a duplicate payment is confirmed, the refund goes back to the original card. — {agentName}',
  bug: 'Hello {name}, sorry about this issue on ticket {ticketId}. I have logged the details for engineering with the steps you described and will update you within {slaHours} hours. If you can share a screenshot or the exact error text, it will speed up the fix. — {agentName}',
  'how-to': 'Hello {name}, happy to help with ticket {ticketId}. The setting you need is under Workspace Settings, and I have included the steps in order. Reply here if any step looks different on your screen. — {agentName}',
  account: 'Hello {name}, for account safety on ticket {ticketId} I need to verify ownership before making changes. Please reply from the account email address, and I will complete the request within {slaHours} hours. — {agentName}',
  complaint: 'Hello {name}, I am sorry we let you down — ticket {ticketId} is being escalated to a manager now. You will get a named owner and a concrete next step within {slaHours} hours, not another generic reply. — {agentName}',
  sales: 'Hello {name}, thank you for your interest (ticket {ticketId}). I can arrange a demo for {company} and send pricing for your team size. What day suits you this week? — {agentName}',
  humanReview: 'Hello {name}, thank you for ticket {ticketId}. A specialist is reviewing this personally because it needs careful handling, and will reply within {slaHours} hours. — {agentName}',
};

const SLA_HOURS = { P1: 1, P2: 4, P3: 8, P4: 24 };

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { INTENTS, TRAINING, EVAL_SET, INBOX, TEMPLATES, SLA_HOURS };
}
