// Setup guides: what the owner of the app must do once on each platform's developer site before real posting works.
export const REDIRECT_URI = 'https://jepkzvunetajsgscoelv.supabase.co/functions/v1/socialsplus-connect';
export const META_PERMISSIONS = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'business_management', 'instagram_basic', 'instagram_content_publish'];

export const GUIDES = [
  {
    id: 'meta', platforms: ['facebook', 'instagram'], title: 'Facebook Pages + Instagram', status: 'ready', cost: 'Free',
    intro: 'One Meta app connects both. While the app is in Development mode, you (and anyone you add to the app as a tester) can connect the Pages and Instagram accounts you manage, so no review is needed for your own brands.',
    steps: [
      'Instagram: switch it to a Professional account (Business or Creator) and link it to your Facebook Page (Instagram → Settings → Account type and tools; Facebook Page → Settings → Linked accounts).',
      'Go to developers.facebook.com, log in with your Facebook account and tap "Get started" to register as a developer (Meta checks your phone number or email).',
      'My Apps → Create app. Name it "Socials Assist Plus". When asked what it does, choose the options for managing your Facebook Page and Instagram content. If asked for an app type, choose Business.',
      'In the app, add the product "Facebook Login for Business" (or "Facebook Login"). Under its Settings, paste this into "Valid OAuth Redirect URIs" and save: {REDIRECT}',
      'Optional but recommended: Facebook Login for Business → Configurations → Create configuration → "User access token" → tick the permissions {PERMS} → copy the Configuration ID.',
      'App settings → Basic: copy the App ID and the App Secret (tap Show). Also fill in a Privacy Policy URL (you need one before going public).',
      'Save them in Supabase (Project → Edge Functions → Secrets): META_APP_ID, META_APP_SECRET and, if you made one, META_CONFIG_ID.',
      'Back here: Accounts → Connect account → "Facebook & Instagram". Log in, tick your Pages and their Instagram accounts, and allow every permission.',
    ],
    later: 'To let other businesses connect (selling the app): verify your business in Meta Business Manager and send the app for App Review for pages_manage_posts, pages_read_engagement, instagram_basic and instagram_content_publish, with a short screen recording of the app posting.',
  },
  { id: 'threads', platforms: ['threads'], title: 'Threads', status: 'next', cost: 'Free',
    intro: 'Uses the same Meta developer account: add the "Threads API" use case to your Meta app (threads_basic and threads_content_publish permissions). Coming in the next update.' },
  { id: 'youtube', platforms: ['youtube'], title: 'YouTube', status: 'later', cost: 'Free',
    intro: 'Needs a Google Cloud project with the YouTube Data API v3 switched on and an OAuth consent screen. Google limits uploads from unverified apps (videos may stay private until Google audits the app).' },
  { id: 'tiktok', platforms: ['tiktok'], title: 'TikTok', status: 'later', cost: 'Free',
    intro: 'Needs a TikTok for Developers app with the Content Posting API. Until TikTok audits the app, posts can only go out as private.' },
  { id: 'linkedin', platforms: ['linkedin'], title: 'LinkedIn', status: 'later', cost: 'Free',
    intro: 'Needs a LinkedIn developer app linked to a company page. Posting as yourself is self-serve; posting to company pages needs LinkedIn to approve the Community Management API.' },
  { id: 'pinterest', platforms: ['pinterest'], title: 'Pinterest', status: 'later', cost: 'Free',
    intro: 'Needs a Pinterest developer app. It starts with trial access; Pinterest must approve standard access for full posting.' },
  { id: 'gbp', platforms: ['gbp'], title: 'Google Business Profile', status: 'later', cost: 'Free',
    intro: 'Needs a Google Cloud project and a request to Google for Business Profile API access, which Google must approve.' },
  { id: 'x', platforms: ['x'], title: 'X (Twitter)', status: 'later', cost: 'Paid',
    intro: 'Needs an X developer account. Posting through the API beyond a small free allowance needs a paid plan, which is expensive. Check X\'s current prices before choosing it.' },
];
