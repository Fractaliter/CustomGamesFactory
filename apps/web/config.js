window.CGF_AUTH = {
  region: "eu-central-1",
  userPoolId: "eu-central-1_NorRzV51K",
  clientId: "57849qaieocpv5h984nuh6qc84",
  domain: "https://customgamesfactory.auth.eu-central-1.amazoncognito.com",
  scopes: "openid email profile aws.cognito.signin.user.admin",
  apiBase: "/api",
  // Player maps: true for everyone, a Cognito group for tests, false for nobody. The API checks AGENT_GROUPS by itself.
  mapAgent: "admin",
  // The button "Wejdź przez Google". Turn it on after infra/aws/provision-google.py --live.
  google: false
};