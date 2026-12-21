---
title: "What an IMDS request from an automotive customer actually asks for — and where suppliers lose time"
slug: imds-request-what-it-asks-for
date: 2026-12-21
description: "A plain walk-through of an IMDS material data request: what the customer fixes, what you must supply, and the steps where the answer stalls."
status: approved
image: imds-request-round-trip.svg
sources:
  - https://public.mdsystem.com/documents/d/imds-public-pages/imds_usermanual_15-4_en
  - https://public.mdsystem.com/en/web/imds-public-pages/new2imds
  - https://www.mdsystem.com/imdsnt/startpage/index.jsp
---

If you supply parts to an automotive customer, sooner or later an e-mail arrives that says an IMDS request is waiting for you. This post walks through what that request contains, what it expects back, and the points where answers usually stall. It describes the process as the IMDS User Manual documents it. It does not cover any single customer's extra rules.

## What IMDS is, in one paragraph

IMDS, the International Material Data System, is the automotive industry's material data system. It was started jointly by several vehicle makers and is now used by almost all global OEMs. Vehicle makers must report on what is in their vehicles, and they pass that duty down the supply chain. Using the browser-based system is free for the supply chains of the participating companies. Your customer does not ask for a spreadsheet of their own design; they ask you to create a **material data sheet (MDS)** inside IMDS.

## The request itself

Before a customer can use the request function, the customer and the supplier have to agree outside IMDS that it will be used. After that, the customer creates a request and sends it to you. It tells you what to deliver and by when:

- **MDS type**: component, semi-component or material.
- **Deadline date** and a named **contact person** at the customer. Both are required.
- **Part or item number**. Also required. This is the customer's number for the part, not yours.
- Optionally: a name, drawing number, drawing change level and purchase order number.
- Optionally: a project, which the customer uses to group many requests.

Anything the customer fills in arrives locked. You cannot overwrite it. If a field is empty, you may enter your own value. That is why a part number that differs by one character from the customer's drawing becomes a real problem later: you cannot fix it on your side, so you have to match the customer's number from the start.

## What you have to deliver

The request does not contain the data. You either create a new MDS or assign an existing one from your own company, and then send it. IMDS distinguishes three kinds of sheet:

- A **material** is a homogeneous structure with no layers. It contains substances.
- A **semi-component** is something that needs further processing before assembly, such as a steel blank or a coated wire. It is used by length, volume or area.
- A **component** is an assembly or part with a defined weight, used in whole quantities: a bolt, a housing, a seat. Its weight is set when you create it and cannot be reduced inside the structure.

So a request for one component is in practice a request for a tree: the component, the materials and semi-components under it, and the substances in each material. The IMDS pages list Recommendation 001, which covers the general structure and change management, as minimum reading for new users.

## Where the time goes

The process steps are short. The delays sit between them.

![A flow of five request statuses: New, Received, Working, Waiting for acceptance and Completed. A red arrow labelled Rejected, reason required, leads from Waiting for acceptance back to Working.](imds-request-round-trip.svg)

**1. The data is not in one place.** The tree needs masses and material descriptions for every part in the component. Your ERP knows the bill of materials. It rarely knows the material grade, the surface treatment or the substance content of what you buy in. Purchased components usually need their own sheet from your own supplier, and you wait for it before you can finish yours.

**2. The weights have to add up.** IMDS compares the weight you measured for a component with the weight calculated from its tree, and it warns when the difference exceeds a limit that depends on the component's weight. A missing mass, a unit mix-up or a placeholder value in the tree shows up in this check when you send the sheet.

**3. The customer can send it back.** When your customer reviews the sheet, they either accept it or reject it. A rejection must carry a reason. The request then goes back to the status "working", and the sheet is yours to correct and send again. The request statuses make the loop visible: new, received, working, waiting for acceptance, completed. Each round trip costs the customer's review time as well as yours.

**4. The deadline belongs to the customer.** The request has a due date, and it only closes when the sheet has been sent and accepted. A sheet that is almost finished, or finished but waiting on a sub-supplier, does not close it.

**5. Nobody sees the request.** If no user in your company has signed up for e-mails about received requests, IMDS sends a weekly summary to the company administrators instead. A request can wait for days in an inbox that nobody reads.

## A short checklist for the next request

- Check the customer's part number, drawing number and change level before you start. You cannot edit them.
- List every purchased item in the component and ask for its sheet at once.
- Write down a mass for every node, with the unit, before you open IMDS.
- Do not enter a zero or a placeholder where the mass is unknown. Find the number or tell the customer what is missing.
- Make sure someone in your company is signed up for e-mails about received requests and requests that are due soon.

## Where this leaves the bill of materials

Almost every step above starts from the same input: the bill of materials, with a mass and a material for each line. Eco360 reads a bill of materials in whatever shape it left your ERP and returns a workbook in which what cannot be answered is marked as not reported, with the reason. If you want to see that on one of your own files, [send us one bill of materials](/#platform). Eco360 prepares part-level IMDS, REACH SVHC, RoHS and PCF data from it.
