export const sections = [
  {
    title: "Getting Started",
    href: "/",
    action: "Open Dashboard",
    steps: [
      "Sign in with your login name or email and your PIN. If you have an existing password-based account, use Existing Account on the login screen.",
      "The Dashboard summarizes ministry activity and follow-ups. Use the menu to open each workspace. On a phone, tap the hamburger menu.",
      "If you cannot sign in with a PIN, ask an elder to regenerate it. Use Forgot Password for an email and password account.",
    ],
  },
  {
    title: "People and Follow-Ups",
    href: "/contacts",
    action: "Open People",
    steps: [
      "Switch between Map and List to find people. Search or filter and select a person to see their details and visit history.",
      "Map View shows territory counts at the overview level. People without a linked territory appear in nearby groups. Zoom in from the overview to show individual pins in the visible area. Cluster colors reflect the most common follow-up color.",
      "List View loads 20 people per page. The recent first page is saved on this device for faster reopening. Use a trusted device. Log out or clear the app cache to remove it. Use Refresh People to fetch the latest records.",
      "Choose Add Person to enter their name and location. Place the pin on the map and complete the available details. Territory links are based on the pin location.",
      "Use Record Visit from a person's details to add a visit. Under two months, regular people are blue and Bible studies are green. Any person becomes yellow at two months, orange at six months and red at one year. Not Interested stays gray. Without a visit, the Date Recorded is used.",
    ],
  },
  {
    title: "Visits",
    href: "/visits",
    action: "Open Visits",
    steps: [
      "Choose Record Visit, select the person and date, and enter the topic and notes. Select the assigned publisher and any partners who participated.",
      "Search or filter visit records by date. Select a person's or publisher's name to open their details. Select notes to read the full visit details.",
      "People, Visits, Publishers, Dashboard, Groups, Territories, Reports, Activity and Planner follow-ups reuse a saved copy on this device after reopening. Older copies refresh in the background. Use the refresh buttons for the latest records. Log out or clear the app cache to remove local copies.",
      "Use Edit Visit to correct a record when permitted. Deletion may require a request and review, depending on your role.",
    ],
  },
  {
    title: "Territories",
    href: "/territories",
    action: "Open Territories",
    steps: [
      "Check the assigned territory for your group. Use the city and group filters to narrow the directory.",
      "Where your role permits, choose Log Work to record when the territory was worked. Use Complete when the work is finished and you have permission.",
      "Open a territory to view its boundary, associated People and work history. Elders can manage assignments and boundaries.",
    ],
  },
  {
    title: "Publishers and Groups",
    href: "/publishers",
    action: "Open Publishers",
    steps: [
      "Publishers opens with your own group selected when you belong to one. Choose All groups to see everyone. Add publisher starts with the selected group.",
      "Search for a publisher and select their name to view their profile, assigned People and visit history, subject to your access.",
      "Use Groups, next to Publishers in the menu, to view group membership. Elders can manage publisher accounts and group assignments according to their permissions.",
    ],
  },
  {
    title: "Personal Planner",
    href: "/planner",
    action: "Open Personal Planner",
    steps: [
      "Use the calendar to review recorded activities. Add personal notes or reminders to organize your own ministry.",
      "Personal notes are private to your account. Avoid putting sensitive information in shared visit notes unless it is needed for ministry coordination.",
    ],
  },
  {
    title: "Reports and Activity",
    href: "/reports",
    action: "Open Reports",
    steps: [
      "Choose a date range and available filters to review ministry summaries.",
      "Elders can review the full Activity log and pending approvals. Other users may see only their own activity.",
    ],
  },
  {
    title: "Settings and Feedback",
    href: "/settings",
    action: "Open Settings",
    steps: [
      "View your profile and group, edit your details, and manage your personal appearance settings. Publisher profile changes may require an elder's approval.",
      "Use Show PIN to view your own PIN when available. Log out on shared devices when you finish.",
      "Use Feedback to request a feature or report a bug. Include the screen and what happened so it can be investigated.",
    ],
  },
];


// App labels and section names remain in English in both versions.
export const taglishSteps: string[][] = [
  [
    "Mag-sign in gamit ang login name o email at PIN mo. Kung may existing password-based account ka, piliin ang Existing Account sa login screen.",
    "Makikita sa Dashboard ang summary ng ministry activity at follow-ups. Gamitin ang menu para buksan ang ibang pages. Sa phone, i-tap ang hamburger menu.",
    "Kung hindi ka makapag-sign in gamit ang PIN, humingi sa elder ng bagong PIN. Gamitin ang Forgot Password kung email at password ang account mo."
  ],
  [
    "Magpalit sa Map View at List View para maghanap ng tao. Gamitin ang search o filters, tapos piliin ang pangalan para makita ang details at visit history.",
    "Awtomatikong sine-save sa device ang recent copy ng People para mas mabilis buksan. Kasama rito ang names, addresses at map locations. Gumamit ng trusted device. Mag-log out o gamitin ang Clear Cache para alisin ang local copies. Piliin ang Refresh People para makuha ang latest records.",
    "Sa Map View, makikita ang counts per territory. Ang walang linked territory ay naka-group ayon sa location. Mag-zoom in mula sa overview para makita ang individual pins sa visible area.",
    "Piliin ang Add Person para ilagay ang name at location. Ilagay ang pin sa map at kumpletuhin ang available details. Naka-base sa pin location ang Territory links.",
    "Gamitin ang Record Visit sa details ng person para magdagdag ng visit. Under two months, blue ang regular at green ang Bible Study. Pag two months, yellow; six months, orange; at one year, red para sa kahit sinong person. Gray pa rin ang Not Interested. Kung wala pang visit, Date Recorded ang basehan."
  ],
  [
    "Piliin ang Record Visit, hanapin ang person at date, at ilagay ang topic at notes. Piliin ang assigned publisher at ang partners na kasama.",
    "Gamitin ang search o date filter para maghanap ng visits. Piliin ang name ng person o publisher para makita ang details. Piliin ang notes para mabasa ang buong visit details.",
    "Sine-save sa device ang recent copies ng People, Visits, Publishers, Dashboard, Groups, Territories, Reports, Activity at Planner follow-ups. Sa background nag-a-update ang older copies. Gamitin ang refresh buttons para sa latest records. Mag-log out o gamitin ang Clear Cache para alisin ang local copies.",
    "Gamitin ang Edit Visit para itama ang record kung may permission ka. Ang deletion ay puwedeng mangailangan ng request at review depende sa role mo."
  ],
  [
    "Tingnan ang assigned territory ng group mo. Gamitin ang city at group filters para mas madaling hanapin ang territory.",
    "Kung may permission ang role mo, piliin ang Log Work para i-record kung kailan na-work ang territory. Gamitin ang Complete kapag tapos na at may permission ka.",
    "Buksan ang territory para makita ang boundary, related People at work history. Puwedeng mag-manage ng assignments at boundaries ang elders."
  ],
  [
    "Sa Publishers, default ang sarili mong group kung may group ka. Piliin ang All groups para makita ang lahat. Sa Add publisher, selected na ang kasalukuyang group.",
    "Hanapin ang publisher at piliin ang name para makita ang profile, assigned People at visit history, depende sa access mo.",
    "Gamitin ang Groups sa tabi ng Publishers para makita ang group membership. Puwedeng mag-manage ang elders ng publisher accounts at group assignments ayon sa permissions nila."
  ],
  [
    "Gamitin ang calendar para makita ang recorded activities. Magdagdag ng personal notes o reminders para ma-organize ang sarili mong ministry.",
    "Private sa account mo ang personal notes. Iwasang maglagay ng sensitive information sa shared visit notes kung hindi kailangan sa ministry coordination."
  ],
  [
    "Piliin ang date range at available filters para makita ang ministry summaries.",
    "Puwedeng tingnan ng elders ang full Activity log at pending approvals. Sa ibang users, maaaring sariling activity lang ang makita."
  ],
  [
    "Tingnan ang profile at group mo, i-edit ang details, at ayusin ang personal appearance settings. Ang publisher profile changes ay maaaring mangailangan ng approval ng elder.",
    "Gamitin ang Show PIN para makita ang sarili mong PIN kung available. Mag-log out kapag shared device ang gamit mo at tapos ka na.",
    "Gamitin ang Feedback para mag-request ng feature o mag-report ng bug. Isama kung anong screen at ano ang nangyari para ma-investigate."
  ]
];
