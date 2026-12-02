# EXDA User Guide — MVP mode (version 6.1.0)

This guide walks you through a test campaign in EXDA, tab by tab, in the order
you use them: from opening a project to exporting the report. Every section has a
screenshot and a short video (5–20 s, no sound) that shows where to click. The
videos are MP4 files in `docs/EXDA-User-Guide/videos/`; open them with any video
player.

> The screenshots and videos use demo projects with **synthetic example data**.
> Your screens show your own project names, runs and values.

---

## Contents

1. [What MVP mode is](#1-what-mvp-mode-is)
2. [Start EXDA](#2-start-exda)
3. [Projects: open, create and find them](#3-projects-open-create-and-find-them)
4. [Project Description](#4-project-description)
5. [Checklist and safety procedures](#5-checklist-and-safety-procedures)
6. [Plan](#6-plan)
7. [DAQ Systems](#7-daq-systems)
8. [Sensors and Cameras Mapping](#8-sensors-and-cameras-mapping)
9. [Gas Mixing](#9-gas-mixing)
10. [Import Data](#10-import-data)
11. [Raw Data Screening — Pressure](#11-raw-data-screening--pressure)
12. [Raw Data Screening — H2 Concentration](#12-raw-data-screening--h2-concentration)
13. [Record the actual ignition time](#13-record-the-actual-ignition-time)
14. [Report](#14-report)
15. [How EXDA protects your data](#15-how-exda-protects-your-data)
16. [Troubleshooting](#16-troubleshooting)
17. [AiRA on your computer (optional)](#17-aira-on-your-computer-optional)

---

## 1. What MVP mode is

MVP (minimum viable product) mode is EXDA for test days: a fast check, after each
run, of whether the run is OK or must be repeated. Detailed analysis for reports
and papers is done elsewhere (for example in MATLAB). MVP mode shows only the tabs
needed to prepare, run and document a campaign, in this order:

| Tab                                                   | What it is for                                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Project Description**                         | What the project is: objective, dates, standard fields that describe it the same way in every project, and the project team |
| **Checklist**                                   | Safety and pre-test checks, signed off, and the project's safety procedures                               |
| **Plan**                                        | The runs of the campaign, their status and details                                                        |
| **DAQ Systems**                                 | The data acquisition systems used                                                                         |
| **Sensors Mapping** / **Cameras Mapping** | Where each sensor and camera is and how it is connected                                                   |
| **Gas Mixing**                                  | Hydrogen fill calculation for each run                                                                    |
| **Import Data**                                 | Selecting the instrument files of a run                                                                   |
| **Raw Data Screening — Pressure**              | A quick look at the pressure signals, with peak pressures in a time range                                 |
| **Raw Data Screening — H2 Concentration**      | A quick look at the measured hydrogen concentration                                                       |
| **Report**                                      | The metadata report of the campaign (PDF or CSV)                                                          |

The **MVP** button in the top bar switches MVP mode on and off; switching it off
can be protected with a password set by whoever installed EXDA. With MVP mode off,
the advanced analysis tabs (pressure analysis, EWT, CFD validation, flame speed,
AiRA, literature) appear as well.

![The project workspace in MVP mode](images/00-workspace.png)

**Development and AI assistance.** EXDA was designed and developed by Javier I.
Camacho. The code and the documentation, including this guide, were written with
the assistance of AI coding tools (OpenAI Codex and Anthropic Claude, including
Claude Opus 5.5). All changes were reviewed by the author. The calculations are
covered by automated tests; the Developer Overview lists what has been verified
against independent references and what has not. Results shown by EXDA are for
quick on-site checks and are not final, publication-grade results.

---

## 2. Start EXDA

**Get EXDA once.** Make a folder called `EXDA` in a local place, for example
`C:\EXDA` or `~/EXDA` (not OneDrive, iCloud Drive, Dropbox or Google Drive), and
put the app inside it:

```bash
mkdir EXDA
cd EXDA
git clone https://github.com/jcam77/EXDA-dashboard.git
```

Without git, download the ZIP from GitHub (**Code → Download ZIP**) and unzip it
inside the `EXDA` folder. After the first start the folder holds three things:

```text
EXDA/
├── EXDA                ← shortcut: double-click to start EXDA
├── EXDA-dashboard/     ← the app (everything EXDA installs is in here)
└── EXDA-Projects/      ← your projects (created by EXDA)
```

**Double-click EXDA.**

- **Windows:** `Run-EXDA-WIN.bat` in the app folder the first time. After that,
  use the **EXDA** shortcut in the `EXDA` folder or in the Start menu. The first
  start asks whether you also want it on the Desktop.
- **macOS:** `EXDA.app` in the app folder the first time. After that, use the
  **EXDA** shortcut in the `EXDA` folder.
- **Linux:** run `Setup-EXDA-LINUX.sh` once, then `Run-EXDA-LINUX.sh`.

**The first start installs what EXDA needs** (a few minutes, internet needed,
about 1–2 GB). The Python packages go into `.venv-win`, `.venv-mac` or `.venv-linux`
and the frontend packages into `node_modules`, both inside the app folder, and
the setup window prints these paths. Nothing else is added to your computer
apart from the shortcuts listed above. Only if Node.js or Python is missing does
EXDA offer to install it for the whole computer (Windows: `winget`, macOS:
Homebrew), and only after you accept. Otherwise it opens the download page.
Every later start only runs a quick check (about two seconds) and opens EXDA in
your web browser. Close the terminal window to stop EXDA.

**Your projects are kept apart from the app,** in `EXDA-Projects` next to it.
App updates never touch them. You can also open projects stored anywhere else,
for example on a lab drive.

**To update EXDA or remove it,** replace or delete only the app folder:

1. Close EXDA (close its terminal window).
2. Delete the app folder `EXDA-dashboard`. **Do not delete the EXDA folder
   around it**, because that holds your projects.
3. For a newer version, put the new app folder in the same `EXDA` folder and
   double-click its launcher. The first start installs the packages again (a few
   minutes) and updates the EXDA shortcuts.
4. To remove EXDA completely, also delete the EXDA shortcuts: in the `EXDA`
   folder and, on Windows, in the Start menu and on the Desktop.

If the Projects page shows a warning **Projects inside the app folder**, your
projects are stored in an older place that an update would delete. Close EXDA,
move them to `EXDA-Projects` as the warning says, and start EXDA again.

Node.js and Python stay on the computer, which is what the next version needs.
To remove them as well, uninstall them like any other program, but only if no
other software uses them. If you got EXDA with `git clone`, updating with
`git pull` in the app folder is quicker: the packages stay, and the next start
installs only what changed.

**Open each project in one window only.** A second window on the same project is
read-only (see [section 15](#15-how-exda-protects-your-data)).

![Home page](images/00-home.png)

---

## 3. Projects: open, create and find them

**Open a project.** On the Home page, click **Open Project**.

1. The window opens in your projects folder (`EXDA-Projects`, or the projects
   folder of the project you opened last). The path at the top shows where you
   are; click any part of it to go back.
   The buttons below it jump to **EXDA projects**, Home, Desktop, Documents and
   your drives. To type or paste a path, click the pen icon.
2. **Click** a folder to select it, **double-click** (or click **›**) to go
   inside. EXDA projects are marked **PROJECT**.
3. Select the project and click **Open**.

The project opens on the **Project Description** tab. Projects you used recently
are also on the Home page under **Recent Projects**. Click **Close Project** (top
right) when you are finished.

![Open Project](images/01-open-project.png)

▶ **Video:** [Open a project](videos/01-open-project.mp4) (9 s)

**Create a project.** On the Home page, click **Create Project**, go to your
projects folder, type the **Project name** and click **Create**. EXDA creates the
project's folders:

```text
EXDA-Projects/
└── <Project>/
    ├── exda-project.json   marks the folder as an EXDA project (keep it)
    ├── Plan/               the experiment plan and the project description
    ├── Raw_Data/           instrument files, one folder per run: Raw_Data/<run>/<DAQ>/
    ├── Clean_Data/         processed data
    ├── CFD_Data/           simulation data
    ├── Reports/            mappings, gas mixing, checklist and exported reports
    ├── Literature/         papers for the project
    ├── Procedures/         RAMS, RAMS appendices and SOPs for the campaign, and
    │                       Other-Procedures (facility rules, manuals, permits)
    ├── Diagrams/           reference diagrams of the setup, one folder per tab:
    │                       DAQ/, Sensors/, Cameras/, Gas-Mixing/
    └── History/            earlier versions of every saved file and a change log
```

Opening a folder that is not an EXDA project never turns it into one silently:
EXDA asks first whether to create the project folders there.

![Create Project](images/02-create-project.png)

▶ **Video:** [Create a project](videos/02-create-project.mp4) (11 s)

**Find your projects.** The **Projects** page (layers icon in the top bar) lists
all projects in your projects folder. Projects that belong together can sit in a
common folder, for example several campaigns of one larger project; they are shown
together in one block with the folder name. Click the block's header to fold it to
one line; EXDA remembers which blocks are folded. The search finds projects by
name, objective and the fields of their Project Description (methods, facility,
keywords, …). **Clear All** empties the folder list until you add a folder with
**Add Projects Root**.

**Research and experimental capabilities.** The card under the summary shows
the terms from the Project Description of the projects listed: methods, measured
quantities, technical skills, facility, fuels and keywords. The more projects use a term, the larger
it is, and each kind of term has its own colour (see the line above the words).
Hold the mouse over a word to highlight it and see which projects use it; click
it to find those projects. While a word or a search is active, a bar above the
list says how many projects are shown (for example *Showing 1 of 3 projects
matching "flame arrival"*); click **Show all**, the **×** in the search box, the
word again or **Filter: … ×** in the card to see all projects again. The card follows the folder and
status you select, so you can compare, for example, only your real projects with
the demo projects left out. It is empty until the projects have a Project
Description (see [section 4](#4-project-description)). Click its header to fold it.

![Projects page with the capabilities card](images/02-projects-page.png)

▶ **Video:** [Projects page: capabilities, groups and search](videos/02-projects-page.mp4) (9 s)

---

## 4. Project Description

The first tab says what the project is.

**Project Objectives** (top): the one-line objective, a longer description, start
date and deadline. They are saved automatically with the experiment plan.

**Standard fields** are the same in every project, so projects can be compared:
research questions, methods, measured quantities, technical skills, facility /
rig, fuels / mixtures, scale & conditions, partners / funding and keywords. Leave a
field empty if it does not apply. The terms in methods, measured quantities,
technical skills, facility, fuels and keywords make up the **research and experimental capabilities** card on the
Projects page (see [section 3](#3-projects-open-create-and-find-them)).

- In term fields, type a term and press **Enter** (or comma). While you type, EXDA
  suggests terms already used in your other projects and shows in how many; pick
  one with the arrow keys and **Enter**, or click it. A typed term that matches a
  known one takes its spelling, so the same thing has the same name everywhere.
- **Backspace** in an empty term field removes the last term; **×** removes one.

**Technical skills** are the skills the project needs, for example DAQ setup, CFD
(OpenFOAM) or 3D CAD design. To keep the same name for the same skill in every
project, they are picked from the **team's skills list**, grouped by category:
type part of a name or category (for example *imag* or *CAD*) and pick a skill.

- **A skill is missing?** Type it and click **Add "…" to the team's skills list**,
  check the name, choose its category (or a new one) and click **Add and use**.
  It is then in the list for everyone, with who added it and when. First check
  that it is not already there under another name.
- The list is shared by all projects in your projects folder and is stored in
  `EXDA-Projects/exda-skills.json`. EXDA never removes skills from it.
- A skill shown in orange with a warning sign is not in your team's list, for
  example in a project from another team. It is kept as it is.

![Technical skills picked from the team's list](images/03-technical-skills.png)

**Project Team** lists who takes part, their roles and the days they are on
site. On a wide screen it is shown beside Project Objectives; on a smaller screen
it is below the standard fields.

- Click **Add member** and type the name (required). Organisation and
  responsibilities (what the person normally does) are optional.
- **Roles**: pick from the suggestions (Project lead, Test lead, Safety officer,
  DAQ operator, Gas handling, Camera operator, First aider, Technician,
  Student/observer, and roles used in your other projects) or type your own and
  press **Enter**. A person can have several roles.
- **Days on site** lists every day from **Start** to **Deadline**, plus any run
  Schedule Date outside them, in the same date format (for example
  `Mon 2026-06-29`). A new member is marked present (✓) on all of them; click a
  day to mark the person absent (–) and click again to undo. A day added later,
  for example when you move the Deadline, shows **?** until you confirm it:
  EXDA never assumes someone was there. **Mark all present** sets every day at
  once.
- Each member is a row that folds: folded, it shows the name, the roles and, if
  the person missed days, a badge such as *4 of 5 days*. Click the row to open
  or fold it. EXDA remembers which rows are open.
- **Order**: drag a row by its handle (⠿), or point at it and use the ↑ ↓
  arrows. The order is kept, for example to list the test lead first.
- **Team notes**: write role swaps and visitors here, for example
  *2026-07-02: A. Hansen absent; M. Larsen covered Safety officer*. Write a swap
  once here rather than in two people's rows.
- Two members with the same name give a warning only, as they can be different
  people.

The team, the days on site and the team notes are part of the **Metadata
Report** (see [section 14](#14-report)), so each exported report records who
was on the team. The **Responsible** line at the top of every export (Plan,
DAQ, mapping, gas mixing and metadata report) names the members with the role
**Project lead** and then **Test lead**. If nobody has either role, the line
says *Not set*: give someone one of these roles before you export.

![Project Team with one member opened: roles and days on site](images/03-project-team.png)

**Extra fields** are for things only this project needs (for example the vent
configuration or the ignition source): click **Add field**, give it a name and a
value. They are kept but not used to compare projects.

Changes are saved automatically about a second after you stop typing; the status
at the top shows *Saving…* and *All changes saved*. **Save Now** in the top bar
saves them too. The description is stored in `Plan/project_description.json`.

![Project Description with term suggestions](images/03-project-description.png)

▶ **Video:** [Describe the project](videos/03-project-description.mp4) (17 s)

---

## 5. Checklist and safety procedures

The **Checklist** tab holds the **Safety Checks** done before each test, the
project's safety procedures, and the **Equipment & Setup** list.
Click the title of **Safety Checks**, **Safety Procedures** or **Equipment &
Setup** to fold the card to one line; the line still shows what is open
(e.g. *6 open*, *8 documents*, *Packed 12/30*). EXDA remembers this per project
in this browser.

1. Tick each check as it is completed, or use **Mark All** / **Mark Group**.
   A complete group folds to one line (✓ 5/5); groups with open checks stay
   open. Click a group's header to fold or open it; a group folded while
   incomplete shows how many checks are still open.
2. Sign off: **Responsible Name**, **University / Institute Initials**, and tick
   **I confirm safety readiness**.

Record anything unusual for a run (a check that could not be done, a deviation)
in that run's notes on its run card in **Plan**.

**Edit the checklist.** Each project has its own checklist. Click **Edit
checklist** to rename groups, add, change, move or delete checks, or add a group.
Nothing is saved until you click **Save checklist**; **Cancel** undoes everything.
A renamed or moved check keeps its tick; EXDA asks before checks are removed.

A new project starts with general safety checks only (test area, personnel and
PPE, rig and gas supply, shakedown), without the names of halls, valves or
procedures of a particular facility. Add those for your facility, or reuse the
checklist of an earlier campaign: in **Edit checklist**, click **Copy checklist
from another project**, choose the project and click **Copy**. The copied
checklist appears in the editor; adjust it, then click **Save checklist** and
confirm. The copied checks start unticked, and the previous checklist is kept in
`History/`.

**Safety Procedures** below the checks lists the documents in the
project's `Procedures/` folder (RAMS, appendices, SOPs) with **Preview**,
**Open PDF** and **Download**. The badge at the top shows how many there are, or
warns when RAMS or SOPs are missing; click it to jump to the list. Put documents
that are not specific to this campaign (facility rules, emergency plans,
equipment manuals, permits) in `Procedures/Other-Procedures/`; they are listed
after the SOPs and are optional. When the card is folded it shows the number of
documents, or which ones are missing; **See Safety Procedures** opens it again.

**Equipment & Setup** (bottom of the tab) is the list of what to bring and set
up for the campaign: instruments, cables and adapters, tools, consumables. It
is checked once per campaign or trip, so **Reset All** does not touch it and it
does not count for the READY status of the safety checks.

- A project has no list until you start one: **Start with the standard
  groups** (DAQ & Sensors; Cables, Power & Adapters; Cameras & Lighting; Gas
  Supply & Mixing; Ignition & Trigger; Tools & Consumables; Data & Documents)
  or **Copy from another project** (items, quantities and notes, no ticks).
  Nothing is saved until you click **Save list**.
- **Edit list** to add, rename, move or delete groups and items. Each item has
  a name, an optional quantity and a note (e.g. *LEMO 4-pin to BNC, 2 spare*).
- Tick an item when it is checked. Switch on **Travel mode** for a campaign
  away from your own lab: each item then has three ticks, **Packed**, **On
  site** and **Returned**, so nothing is forgotten on the way there or left
  behind. Switching keeps all ticks.
- A group folds when all its items are ticked; click its header to open it.
  In travel mode the groups follow the step of the trip the list is at:
  while not everything is packed they count **Packed** (a fully packed group
  shows *Packed 3/3* and folds); once everything is packed they count **On
  site**, and then **Returned**. The column of the current step is highlighted.
- Its progress is shown as a separate line under the safety progress bar
  (*Checked 12/30*, or in travel mode three bars: packed, on site, returned);
  click it to jump to the list. It never changes the READY status.
- The list, with its ticks, is part of the Metadata Report.

![Equipment & Setup list in travel mode](images/04-equipment.png)

![Checklist](images/04-checklist.png)

![Safety procedures of the project](images/04-safety-procedures.png)

▶ **Video:** [Checklist and safety procedures](videos/04-checklist.mp4) (16 s)

---

## 6. Plan

The **Plan** tab holds the runs of the campaign. The objective, description and
dates are in **Project Description**.

The figures and the campaign schedule are at the top. Below them, each run group
is one row with its run count and status (done, error, cancelled, missing
metadata); click a row to show its runs.

- **Campaign Schedule** shows the campaign, from **Start** to **Deadline** of
  Project Description. Runs dated outside it (for example an old test date) are
  left out, with a note such as *1 run outside these dates not shown*; **Show all
  dates** shows every run and **Campaign dates only** goes back. Without a Start
  date the chart shows all dates. Drag a run in the chart to change its date.
- **Filters** above the run groups, each with its count: **All**, **Open** (not
  done and not cancelled: what is left), **Errors** and **Missing metadata**
  (runs without H2 %, ignition, vent or a data file). With a filter on, only the
  groups with matching runs are shown, open, with only those runs (*2 of 8 runs
  shown*). A filter only changes what is shown.

1. Start a group: click **New Run Group** and enter the **Group ID** (e.g.
   `VH2D-G01`), an optional objective and the first run: **Run #** (e.g. `1`, or
   `1-R1` for a repeat), **H2 vol.%** and the planned date. The run name is built
   from these (here `VH2D-G01-01`); a manual run name replaces it. Click
   **Create Group**.
2. Add the other runs from inside the group: open it and click **Add Run**. The
   next run number is filled in; enter H2 vol.% and the date, then click
   **Add Run**. Repeat for every run.
3. Click **Sync run folders**. This creates `Raw_Data/<run>/` for every run; that
   is where the instrument files of the run go.
4. Click the **pen icon** on a run to open its **run card**: ignition position,
   vent, notes, the data files of the run, status flags (done, error, cancelled)
   and, after the test, the actual ignition time. Click **Save Run Card**.

The figures at the top show days until the deadline, pace, cancelled, error and
preparation runs, and completion. Initial pressure and temperature (P0, T0) are
shown on the run card but are entered in **Gas Mixing**, where they are measured.

**Renaming a group** (Apply Group Rename) also renames the run folders on disk.
EXDA first lists every folder that will be moved and asks you to confirm; either
all folders are renamed or none.

![Plan](images/05-plan.png)

![Run groups](images/05-run-groups.png)

![Run card](images/05-run-card.png)

▶ **Video:** [Add a run and open its run card](videos/05-plan.mp4) (15 s)

---

## 7. DAQ Systems

In **DAQ Systems**, click **Add DAQ**, fill in name, measured quantity, vendor,
model, serial number, sampling rate, channel count and calibration details, and
click **Save DAQ**. The list can be exported as CSV or PDF.

**Reference diagrams** (for example the measurement chain or the mixture
sampling system) belong to the project: they are the files in the project's
`Diagrams/DAQ/` folder, not files in the app, so each campaign keeps the
diagrams of the setup it actually used. The same panel is on **Sensors
Mapping** (`Diagrams/Sensors/`, e.g. the sensor mounting positions), **Cameras
Mapping** (`Diagrams/Cameras/`, e.g. a camera layout to repeat) and **Gas
Mixing** (`Diagrams/Gas-Mixing/`).

- **Add file** copies a PDF, PNG or JPG into that folder; **Open folder** opens
  it on the computer, so you can also copy files there yourself and click
  **Refresh**. A tab can have several diagrams.
- They are listed, and put into the exports, in file-name order: start the
  names with a number (`01_Measurement-Chain.pdf`, `02_Mixture-Sampling.pdf`)
  to set the order. Every page of a PDF is included in the PDF export.
- Adding never replaces a file: a file with the same name is refused, so give a
  new version a new name (for example `…_v002.pdf`).
- An export of a tab without diagrams says *None in this project
  (Diagrams/…/)*; EXDA never puts in a diagram from elsewhere.

![DAQ Systems](images/06-daq-systems.png)

▶ **Video:** [Add a DAQ system](videos/06-daq-systems.mp4) (14 s)

---

## 8. Sensors and Cameras Mapping

In **Sensors Mapping**:

1. Click **Generate from Plan**. This creates one mapping for each run group of
   the plan.
2. Click **Add Sensor** and fill in the sensor: ID, measured quantity, DAQ system
   and channel, serial number, sensitivity and unit, location, coordinates and
   mounting. Click **Save Sensor**.
3. EXDA checks the fields against the sensor type, for example: a trigger channel
   is a voltage and has no sensitivity; a concentration sensor cannot have a
   pressure unit such as pC/bar; two active sensors at the same coordinates are
   flagged.

**Coordinate origin.** The point the x, y, z positions are measured from
depends on your rig, so EXDA does not fill it in. Type it for the first sensor
of a mapping (**Type the origin**); after that, a new sensor in the same mapping
starts with that origin (*Same as the other sensors in this mapping*), and the
list offers the origins already used in the project. A new sensor also starts
without a DAQ system or manufacturer: fill them in, they are listed as open
issues until then.

**When a run used a different setup** (a probe missing, a sensor moved, a cable
swapped), open **Per-run overrides**, choose the run and click
**Create / open run override**. The run gets its own copy of the group mapping;
change only what differs. The table shows which mapping each run uses.

**Cameras Mapping** works the same way (**Add Camera**), including the coordinate
origin.

![Sensors Mapping](images/07-sensors-mapping.png)

![Per-run override](images/07-run-override.png)

![Cameras Mapping](images/07-cameras-mapping.png)

▶ **Video:** [Sensors mapping and a per-run override](videos/07-sensors-mapping.mp4) (10 s)

---

## 9. Gas Mixing

In **Gas Mixing**:

1. Choose the **Campaign Group** and the **Run / Test**.
2. Enter the measured values: relative humidity, MFC setpoint, chamber pressure
   (choose its unit: Pa, hPa, kPa or bar) and chamber temperature. These stay
   empty until you enter them, and EXDA refuses to calculate without them.
3. Click **Calculate**.
4. Click **Save Run**.

> **Check the chamber values of a new run.** For a run without a saved record,
> the chamber dimensions and the volume corrections (pipes, hotwire assembly,
> welded parts, bolts) are copied from the last saved record of the project, and
> a note names that run: check that they are still right, in particular the
> **pipes volume**, as a wrong volume gives a wrong H2 mass and injection time.
> In a project without gas records these fields are empty: enter your chamber's
> values (0 where there is none); EXDA does not assume them and does not
> calculate without them. Also check the **MFC standard conditions** (shown under
> *Standards & constants*, default 25 °C / 101 325 Pa) against the calibration of
> your MFC.

If you change an input after calculating, the result is marked **STALE** and
cannot be saved until you calculate again, so a saved record always matches its
inputs. **Check records** lists inconsistencies in the saved records (for example
a missing humidity, or a pressure of exactly 101 325 Pa that looks like a
default); it never changes the records. Every saved change keeps the earlier
version of the record.

![Gas Mixing](images/08-gas-mixing.png)

▶ **Video:** [Gas mixing: enter, calculate, save](videos/08-gas-mixing.mp4) (15 s)

---

## 10. Import Data

1. After the test, copy the instrument files into the run folder:
   `Raw_Data/<run>/<DAQ>/` (for example `Raw_Data/VH2D-G01-01/DAQ-1/`).
2. Open **Import Data** and click **Select Import Folder**. Select the run's
   folder and click **Use Folder**. EXDA reports how many files it found; click
   **Close**.
3. In **Pressure Data** choose the pressure file(s) of the run; in
   **Concentration Measurements** the H2 file(s).

Supported file types: csv, txt, dat, asc, mf4 and tpc5.

![Import Data](images/09-import-data.png)

▶ **Video:** [Import the files of a run](videos/09-import-data.mp4) (12 s)

---

## 11. Raw Data Screening — Pressure

This tab is the quick look after a run: are the signals there, is anything
clipped, and what are the peak pressures?

**The plot.** Choose the file and the channels to show. For speed, long recordings
are shown in reduced form: the signal is split into short intervals and every
interval keeps its lowest and highest sample per channel, so **peaks and clipping
are always visible**. The tiles above the plot show the real number of samples in
the file, how many are drawn, and the real sampling rate. For the exact waveform
between those points, tick **Full Resolution** or set a time window.

- **Units come from the file.** Channels stored in bar or Pa are converted to kPa
  only as a unit change (tick or untick *Convert pressure to kPa*); a trigger
  channel in V stays in V. A channel's unit can be changed by hand if the file has
  none.
- **A unit that is not in the file is marked.** If the file gives no unit for a
  channel, EXDA shows **unit assumed** when it took one from the channel name
  (for example V for a channel called *Trigger*) or from the export layout, and
  **no unit in file** when it shows the raw values. Point at the badge to see why.
  A unit you chose by hand shows **unit set by you**. The badges appear in the
  channel list, above each plot and in the peak table; check those channels
  before you trust the values.

**Peak pressures.** Under the plot, set the time range of the event (**Start** and
**End**, in s) and click **Calculate peaks**. The range is shaded in the plot.

- The table shows, for each ticked channel, the **maximum** and the **time of the
  maximum** inside the range, calculated from **every sample** of the file (not
  from the reduced plot), on the raw values: no filter, no baseline correction.
- A time range is required. The maximum over the whole recording would often be a
  late-time disturbance, not the event: in the demo run, channel P5 has an
  electrical spike at 1.25 s that is 14 times higher than its real peak.
- Pressure channels are ticked, trigger and voltage channels are not; change the
  ticks as needed. Values are shown in the plot's unit, with a note when the file
  recorded another unit (*recorded in bar*).
- If you change the range or the ticks, the values are cleared until you click
  **Calculate peaks** again.
- The table is for the screen only; nothing is written to the project.

![Pressure screening](images/10-screening-pressure.png)

![Peak pressures in a time range](images/10-peak-table.png)

▶ **Video:** [Screen the pressure signals and their peaks](videos/10-screening-pressure.mp4) (14 s)

---

## 12. Raw Data Screening — H2 Concentration

This tab shows the measured hydrogen concentration of the selected file.

- **BGA concentration** values are recorded in ppm; tick *Convert ppm to vol.%*
  to show vol.% (10 000 ppm = 1 vol.%).
- **H2 sensor (H2S) logs** that contain several recordings show a **Recording in
  this file** selector. Recordings are never joined. A recording that is
  identical to one in another run's file is pointed out.

![H2 concentration screening](images/11-screening-h2.png)

▶ **Video:** [Screen the H2 concentration](videos/11-screening-h2.mp4) (11 s)

---

## 13. Record the actual ignition time

The plan holds planned dates; the actual firing time belongs on the run card.

1. In **Plan**, open the run card (pen icon).
2. Click **Suggest from instrument files**. EXDA lists the time stamps found in
   the run's files, each with its source and time zone (for example the start of
   an MF4 recording, or the last BGA log entry).
3. Click **Use** next to the stamp that matches the ignition, or type the logbook
   time yourself, **with the time zone** (e.g. `2026-12-01T10:05:00+01:00`).
4. Click **Save Run Card**.

Nothing is filled in automatically. Some stamps are only hints: a DAQ start time
can be the same for several runs of one session.

![Actual ignition time suggestions](images/12-ignition-time.png)

▶ **Video:** [Record the actual ignition time](videos/12-ignition-time.mp4) (12 s)

---

## 14. Report

Open **Report** and click **Export PDF** or **Export CSV**. The metadata report
combines the project team (with the days on site and team notes), the
Equipment & Setup list (with its ticks), plan, DAQ systems, sensors and cameras
mapping and gas mixing, with the reference diagrams of each tab.

Export the metadata report at the end of each test day: the dated file is a
record of that day that later edits do not change.

Reports are saved in the project's `Reports/` folder with the date **and time** in
the file name (e.g. `…_Metadata_Report_2026-12-01_143205.pdf`), so an earlier
report is never overwritten. Plan, DAQ, mapping and gas mixing tables can also be
exported from their own tabs.

![Report exported](images/13-report.png)

▶ **Video:** [Export the report](videos/13-report.mp4) (8 s)

---

## 15. How EXDA protects your data

- **Raw data is only read.** EXDA never changes the instrument files.
- **Earlier versions are kept.** Before a project file changes, the previous
  version is copied to `History/` and the change (who, when, which field,
  old → new) is written to `History/change_log.jsonl`. The version saved on the
  test day can always be retrieved.
- **Safe saving.** Files are written so that a crash or power cut leaves either
  the old or the new version, never a broken file.
- **One editor per project.** While a project is open for editing in one window
  (on any computer), every other window shows **Read-only** and saves nothing.
  When the first window is closed, the other one can edit after about 30 seconds;
  reload it first. **Take over editing** is only for when the other EXDA crashed.
- **No silent overwrites.** If a file was changed elsewhere after you opened it,
  your save is refused with *“changed elsewhere … reload”* instead of overwriting
  the other change.
- **No silent defaults for measurements.** Missing measured values stay missing;
  EXDA tells you instead of guessing. (See the note on chamber values in
  [Gas Mixing](#9-gas-mixing).)
- **Projects are marked.** Every project folder holds `exda-project.json`; EXDA
  never treats an ordinary folder as a project, and asks before creating project
  folders anywhere.
- **Archiving closes the campaign.** Set the project status (top bar or project
  card) to **Archived** when the campaign is finished. EXDA first checks:
  - every report, PDF and CSV (Metadata Report, Plan, DAQ Systems, Sensors
    Mapping, Cameras Mapping, Gas Mixing): **missing**, or **outdated** when the
    data changed after the latest export. **Export … now** creates all of them
    in one click from the saved data;
  - runs still open and runs with missing metadata.

  **Archive** (or **Archive anyway** when warnings remain) records the date and
  what was still missing. An archived project is **read-only**: the banner says
  *Archived on …: read-only*, nothing can be saved, exports still work. To change
  it again, click **Unarchive…** and give **your name** and **the reason**; both
  are kept in the project's archive history. A project whose runs are all done is
  not archived until you choose Archived.

![Read-only window](images/14-read-only.png)

▶ **Video:** [What a second window shows](videos/14-read-only-second-window.mp4) (7 s)

---

## 16. Troubleshooting

| Message or symptom                                              | What to do                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| *“Backend not running?”*, or no projects and folders appear | Look at the terminal window that runs EXDA. If it says *“another program answers on port …”*, that program uses EXDA's port: on a Mac this is often **AirPlay Receiver** (System Settings → General → AirDrop & Handoff → switch off AirPlay Receiver). If the window is closed, start EXDA again. |
| **Read-only** banner                                      | The project is open in another window or on another computer. Close that one and reload this one. Use **Take over editing** only if the other EXDA crashed.                                                                                                                                                |
| *“… was changed elsewhere … reload”*                      | Someone saved the same file after you opened it. Reload the page, then redo your change.                                                                                                                                                                                                                         |
| Gas Mixing result marked **STALE**                        | An input changed after calculating. Click **Calculate** again, then **Save Run**.                                                                                                                                                                                                                    |
| *“Missing required input …”* in Gas Mixing                 | Enter the missing measured value; EXDA does not substitute a default.                                                                                                                                                                                                                                            |
| Peak pressures: *“Set a time range …”*                     | Enter **Start** and **End** (in s) of the event, then click **Calculate peaks**.                                                                                                                                                                                                               |
| Peak values cleared                                             | The range or the ticked channels changed; click **Calculate peaks** again.                                                                                                                                                                                                                                 |
| H2S file: *“contains 2 recordings; choose one”*             | Choose the recording in **Recording in this file**.                                                                                                                                                                                                                                                        |
| A file does not appear in Import Data                           | Check that it is inside `Raw_Data/<run>/` and has a supported type: csv, txt, dat, asc, mf4, tpc5.                                                                                                                                                                                                             |
| TPC5 file: *“… has no valid sampleRateHertz …”* (or another attribute) | The file lacks the sample rate, the scaling or the trigger position of a channel. EXDA does not guess them, as a wrong value would give wrong times or pressures. Export the file again from the DAQ software. |
| TPC5 file: *“… channels … have different sample rates …”* | The channels cannot share one time axis in the preview. Read them one at a time in the peak table of **Raw Data Screening — Pressure**. |
| *“Some project files cannot be read”* when opening a project | A file is damaged or incomplete (for example half copied from a shared or cloud folder). EXDA does not save over it. Restore it from the project's `History/` folder or a backup, then open the project again. |
| *“Not an EXDA project yet”* when opening a folder           | You opened a folder without project folders (for example a folder that only groups projects). Click **Cancel** and open one of the projects inside it, or **Create project folders** if it really is a new project.                                                                                  |
| A project is missing from the Projects page                     | Check that it is inside your projects folder (at most three folder levels deep) and contains `exda-project.json` or a `Plan/` folder with an experiment plan.                                                                                                                                                |
| AiRA shows **Cloud Limit** or *“Ollama cloud limit reached”* | The selected model runs on Ollama's servers and the Ollama account has no cloud allowance left. Choose a model marked *(this computer)*, or install one (see [section 17](#17-aira-on-your-computer-optional)). |
| The first start stops with a message about Node.js or Python    | Install the program it names (or accept the offer to install it), then double-click EXDA again.                                                                                                                                                                                                                  |

---

## 17. AiRA on your computer (optional)

AiRA, the research assistant, is not part of MVP mode: it appears with MVP mode
off. Everything else in EXDA works without it. AiRA uses **Ollama**, a free
program that connects to language models. EXDA does not install Ollama; set it up
once on each computer where you want to use AiRA (Windows, macOS or Linux).

1. Download and install Ollama from **ollama.com** (Download).
2. **Sign in to your Ollama account** on that computer: in the Ollama app, or in a
   terminal (Windows: *Command Prompt* or *PowerShell*):

   ```text
   ollama signin
   ```

3. Add the cloud model once (this downloads only a small reference, not the model):

   ```text
   ollama pull gpt-oss:20b-cloud
   ```

4. Start EXDA, open **AiRA** and press the refresh button next to **Model**. EXDA
   finds Ollama on the same computer by itself. Cloud models are marked
   *(cloud)* and show an orange **Cloud model** badge.

Good to know about cloud models:

- They run on Ollama's servers, so each computer must stay signed in, and each
  person uses the cloud allowance of the account they signed in with.
- When that allowance is used up, AiRA shows **Cloud Limit** with the reason.
  Wait for the allowance to renew, add credits on ollama.com, or use a model on
  your computer (below).
- Your question and the project details AiRA sends with it go to Ollama's servers.
  Check with your project lead before using AiRA with data that is not public.

**Alternative: a model on your computer.** `ollama pull qwen3:8b` (about 5 GB,
16 GB of memory) or `ollama pull gpt-oss:20b` (about 14 GB, 32 GB of memory)
installs a model that runs on the computer itself: no login, no allowance, and
nothing leaves the computer, but answers are slower. AiRA lists such models first,
marked *(this computer)*, with a green **On this computer** badge.
