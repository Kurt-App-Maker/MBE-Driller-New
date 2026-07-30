// Subtopic taxonomy + NCBE frequency tiers, transcribed from the
// florida-bar-mbe skill's references/question-writing.md. Subtopic strings
// must match question JSON exactly.

export const SUBJECTS = {
  "Civil Procedure": {
    key: "civpro",
    file: "civpro.json",
    subtopics: {
      "Subject-Matter Jurisdiction": "HIGH",
      "Personal Jurisdiction": "HIGH",
      "Venue & Transfer": "MED",
      "Service & Process": "MED",
      "Pleadings & Amendments": "HIGH",
      "Joinder & Parties": "HIGH",
      "Class Actions": "LOW",
      "Discovery": "HIGH",
      "Pretrial Motions & Summary Judgment": "HIGH",
      "Trial & Post-Trial Motions": "MED",
      "Appeals & Appellate Review": "MED",
      "Preclusion": "MED",
      "Erie Doctrine": "MED",
    },
  },
  "Constitutional Law": {
    key: "conlaw",
    file: "conlaw.json",
    subtopics: {
      "Justiciability": "MED",
      "Separation of Powers": "MED",
      "Federalism & Preemption": "MED",
      "Commerce Clause & Congressional Powers": "MED",
      "State Action": "HIGH",
      "Procedural Due Process": "HIGH",
      "Substantive Due Process": "HIGH",
      "Equal Protection": "HIGH",
      "Takings & Contracts Clause": "LOW",
      "First Amendment — Speech & Press": "HIGH",
      "First Amendment — Religion": "HIGH",
      "Privileges & Immunities": "LOW",
    },
  },
  "Contracts": {
    key: "contracts",
    file: "contracts.json",
    subtopics: {
      "Offer & Acceptance": "HIGH",
      "Consideration": "HIGH",
      "Formation Defenses": "MED",
      "Statute of Frauds": "LOW",
      "Parol Evidence & Terms": "MED",
      "UCC Formation & Battle of the Forms": "HIGH",
      "Conditions & Performance": "HIGH",
      "UCC Performance & Risk of Loss": "HIGH",
      "Warranties": "LOW",
      "Breach & Anticipatory Repudiation": "HIGH",
      "Remedies & Damages": "MED",
      "Third-Party Beneficiaries": "LOW",
      "Assignment & Delegation": "LOW",
      "Discharge & Impracticability": "MED",
    },
  },
  "Criminal Law": {
    key: "criminal",
    file: "criminal.json",
    subtopics: {
      "Homicide": "HIGH",
      "Other Crimes Against the Person": "MED",
      "Property & Theft Crimes": "MED",
      "Burglary & Arson": "MED",
      "Inchoate Offenses": "MED",
      "Accomplice Liability": "MED",
      "Mens Rea & Mistake": "MED",
      "Defenses": "MED",
    },
  },
  "Criminal Procedure": {
    key: "crimpro",
    file: "crimpro.json",
    subtopics: {
      "Fourth Amendment — Searches & Seizures": "HIGH",
      "Fourth Amendment — Warrants & Exceptions": "HIGH",
      "Arrest, Stop & Frisk": "MED",
      "Fifth Amendment — Miranda & Confessions": "HIGH",
      "Sixth Amendment — Right to Counsel": "HIGH",
      "Identifications": "LOW",
      "Exclusionary Rule & Fruits": "MED",
      "Pretrial & Trial Rights": "LOW",
      "Double Jeopardy": "LOW",
    },
  },
  "Evidence": {
    key: "evidence",
    file: "evidence.json",
    subtopics: {
      "Relevance & 403": "HIGH",
      "Character Evidence & Habit": "HIGH",
      "Other Acts (404(b))": "HIGH",
      "Hearsay — Non-Hearsay & Exemptions": "HIGH",
      "Hearsay — Exceptions": "HIGH",
      "Confrontation Clause": "MED",
      "Impeachment & Rehabilitation": "HIGH",
      "Privileges": "LOW",
      "Writings & Best Evidence": "LOW",
      "Opinion & Expert Testimony": "HIGH",
      "Judicial Notice & Presumptions": "LOW",
      "Presentation of Evidence": "MED",
    },
  },
  "Real Property": {
    key: "realproperty",
    file: "realproperty.json",
    subtopics: {
      "Present Estates & Future Interests": "HIGH",
      "Concurrent Ownership": "MED",
      "Landlord-Tenant": "MED",
      "Easements & Licenses": "HIGH",
      "Covenants & Equitable Servitudes": "HIGH",
      "Adverse Possession": "MED",
      "Land Sale Contracts": "HIGH",
      "Deeds & Delivery": "HIGH",
      "Recording Acts": "HIGH",
      "Mortgages & Foreclosure": "HIGH",
      "Fixtures": "LOW",
      "Zoning, Support & Water Rights": "LOW",
    },
  },
  "Torts": {
    key: "torts",
    file: "torts.json",
    subtopics: {
      "Intentional Torts & Defenses": "MED",
      "Negligence — Duty & Breach": "HIGH",
      "Negligence — Causation": "HIGH",
      "Negligence — Damages & Defenses": "HIGH",
      "Strict Liability": "MED",
      "Products Liability": "HIGH",
      "Vicarious Liability & Joint Tortfeasors": "MED",
      "Defamation": "LOW",
      "Privacy Torts": "LOW",
      "Nuisance": "LOW",
      "Misrepresentation & Economic Torts": "LOW",
    },
  },
};

export const SUBJECT_NAMES = Object.keys(SUBJECTS);

export function allSubtopics() {
  const out = [];
  for (const [subject, def] of Object.entries(SUBJECTS)) {
    for (const [subtopic, tier] of Object.entries(def.subtopics)) {
      out.push({ subject, subtopic, tier });
    }
  }
  return out;
}

export function subjectForKey(key) {
  return SUBJECT_NAMES.find((name) => SUBJECTS[name].key === key);
}
