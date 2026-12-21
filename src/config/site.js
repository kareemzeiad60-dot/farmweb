// Details shown on the landing page, index.html (About, Plans, Privacy Policy, Terms of Use, Contact).
// Fill in operatorName and contactEmail before sharing the page publicly.
window.FIELDWISE_SITE = {
  operatorName: "KMgroub", // person or company that runs this site, e.g. "Green Valley Farms"
  contactEmail: "", // where people can reach you about privacy, support or account deletion
  // Visitors who are already signed in see a "Dashboard" button. Set to true to send them straight
  // to the app instead of showing this page.
  autoOpenAppWhenSignedIn: false,
  lastUpdated: "2026-12-21", // update when you change the policies (YYYY-MM-DD)
  // Fieldwise does not take payments yet. Edit these cards when you decide on paid plans.
  plans: [
    {
      name: "Free",
      price: "Free",
      note: "No payment required",
      status: "Available now",
      features: [
        "All modules: crops, apiary, livestock, equipment, finance and tasks",
        "Your records stay in your browser. Nothing is sent to a server",
        "Automatic backup copies in your browser, and backup files you download",
        "Reminders and Arabic with right-to-left layout",
      ],
      cta: { label: "Get started", href: "app.html?mode=signup" },
    },
    {
      name: "Paid plans",
      price: "Later",
      note: "Not available yet",
      status: "Planned",
      features: [
        "Cloud sync: your records saved to your account and available on every device",
        "Teams: invite managers, workers and viewers",
        "Cloud backup copies",
        "Intended for larger farms and cooperatives",
        "Details and prices will be published here before anything is charged",
      ],
      cta: { label: "Ask to be notified", href: "#contact" },
    },
  ],
};
