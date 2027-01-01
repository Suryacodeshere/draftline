import { createApp } from '../dist/app.js';
import { examples } from '../dist/examples.js';

// Offline examples only. The Gemini server never imports this file.
const drafts = [
  {
    subject: 'An update on your delivery',
    professional: 'We apologise for the delay in your delivery. We will share an update as soon as tracking is available.',
    friendly: 'We’re sorry your delivery is taking longer than expected. We’ll send you an update as soon as we have tracking information.',
    formal: 'Please accept our apologies for the delay in your delivery. We will provide an update as soon as tracking information becomes available.',
    empathetic: 'We know a delayed delivery can disrupt your plans, and we’re sorry to keep you waiting. We’ll let you know as soon as tracking is available.',
  },
  {
    subject: 'Following up on our proposal',
    professional: 'I’m following up on the proposal we sent. Do you have any questions, or would you like to schedule a call to discuss it?',
    friendly: 'Have you had a chance to look over our proposal? I’d be happy to answer any questions or find a time for a quick call.',
    formal: 'I am writing to follow up on the proposal we sent. Please let me know if you have any questions or would like to arrange a call.',
    empathetic: 'Reviewing a proposal can take time. If a conversation would be helpful, I’m happy to arrange a call or answer your questions by email.',
  },
  {
    subject: 'Thank you for your checkout feedback',
    professional: 'Thank you for sharing your feedback on our new checkout experience. We welcome any further suggestions you may have.',
    friendly: 'Thanks for taking the time to tell us about the new checkout! If anything else comes to mind, we’d love to hear it.',
    formal: 'Thank you for taking the time to review our new checkout experience. We would appreciate any additional suggestions you may have.',
    empathetic: 'We appreciate the time you took to share your experience with our new checkout. If there’s anything else we could make easier, we’d love to hear it.',
  },
];

const app = createApp(async ({ purpose, tone }) => {
  const sample = drafts[examples.findIndex(item => item.purpose === purpose)];
  return { subject: sample.subject, message: sample[tone] };
}, { preview: true });

const port = Number(process.env.PORT || 3000);
app.listen(port, '127.0.0.1', error => {
  if (error) {
    console.error('Preview could not start. Check that PORT is available.');
    process.exitCode = 1;
    return;
  }
  console.log('Draftline · Local sample mode · http://127.0.0.1:' + port);
});
