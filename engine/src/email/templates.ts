export function renderAssignmentEmail(params: {
  playerName: string;
  avatarName: string;
  epistemology: string;
  hint: string;
  submitUrl: string;
}): { subject: string; html: string } {
  return {
    subject: `Your Lens Assignment — ${params.avatarName}`,
    html: `
      <h2>Hello ${params.playerName},</h2>
      <p>You have been assigned <strong>${params.avatarName}</strong> (${params.epistemology}).</p>
      <p><strong>Your hint:</strong></p>
      <p>${params.hint}</p>
      <p><a href="${params.submitUrl}">Submit your response</a></p>
    `.trim()
  };
}

export function renderReminderEmail(params: {
  playerName: string;
  submitUrl: string;
}): { subject: string; html: string } {
  return {
    subject: 'Reminder: Your Council response is due',
    html: `
      <p>Hello ${params.playerName},</p>
      <p>This is a quick reminder to submit your response.</p>
      <p><a href="${params.submitUrl}">Submit your response</a></p>
    `.trim()
  };
}

export function renderDeliberationInvite(params: {
  playerName: string;
  deliberationUrl: string;
}): { subject: string; html: string } {
  return {
    subject: 'The Council Deliberation is live',
    html: `
      <p>Hello ${params.playerName},</p>
      <p>The deliberation is ready. Join the live synthesis:</p>
      <p><a href="${params.deliberationUrl}">Join the deliberation</a></p>
    `.trim()
  };
}
