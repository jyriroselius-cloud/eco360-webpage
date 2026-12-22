---
title: "Part-level PCF: what a buyer means when they ask a subcontractor for a carbon footprint"
slug: part-level-pcf-what-buyers-ask
date: 2026-12-22
description: "What a product carbon footprint for one part covers, which boundary applies to a part you make, and what a buyer needs next to the number."
status: approved
image: part-level-pcf-what-buyers-ask.svg
sources:
  - https://ghgprotocol.org/product-standard
  - https://GHGprotocol.org/sites/default/files/standards/Product-Life-Cycle-Accounting-Reporting-Standard-EReader_041613_0.pdf
  - https://www.iso.org/standard/71206.html
  - https://www.iso.org/news/ref2317.html
---

The request is often one line: "Please send the PCF for part number such-and-such." PCF stands for product carbon footprint. For a subcontractor that makes machined, stamped, moulded or assembled parts, that line raises more questions than it answers. Which part of the part's life? Per piece or per kilogram? This post explains what the buyer is most likely asking for, using the two methods most requests point to: the GHG Protocol Product Standard and ISO 14067. It describes those documents. It does not cover any single customer's template.

## Two methods behind the request

The **GHG Protocol Product Life Cycle Accounting and Reporting Standard** (the Product Standard) is a method for measuring greenhouse gas emissions across a product's life: raw materials, manufacturing, transportation, storage, use and disposal. Its page notes that it helps companies respond to customer demand for environmental product information, which is exactly the situation a supplier is in.

**ISO 14067** sets out principles, requirements and guidelines for quantifying and reporting the carbon footprint of a product. It deals with one impact category only, climate change. It also covers a *partial* carbon footprint, which matters for parts, as the next section shows. Carbon offsetting and the communication of a footprint are outside its scope.

Both are under review. ISO lists the 2018 edition as current and a revision as under development, and in February 2026 the GHG Protocol named its participants in a joint working group with ISO that is developing an updated, harmonised product-level standard. For now, a buyer who names either method is asking for the same kind of number.

## Your part is an intermediate product

The Product Standard splits a product's life into five stages: material acquisition and pre-processing, production, distribution and storage, use, and end-of-life. For a **final product**, the boundary must cover all five: cradle-to-grave.

Most parts a subcontractor ships are **intermediate products**: they become part of something else. You usually do not know how the finished vehicle or device will be used, or for how long. For that case the standard allows a **cradle-to-gate** boundary: a partial inventory that runs from material acquisition until the part leaves your gate, and does not include use of the final product. ISO 14067's partial footprint covers the same idea.

So when an OEM or tier-one buyer asks for a part's PCF, they almost always mean cradle-to-gate. They add the later stages themselves, because they know what the part goes into. If the request does not say which boundary, ask. It changes what you report.

## The unit is the part, not the factory

For an intermediate product whose final function is unknown, the Product Standard sets the unit of analysis as the **reference flow**: an amount of the product, such as one piece or one kilogram of the part. The result is reported in CO₂e per that unit.

This is where the request differs from a company footprint. Your company inventory adds up a whole site for a year. The buyer wants a share of that, attached to one part number. Two things follow:

- **Allocation.** One factory makes many parts on shared machines and under one electricity meter. The Product Standard says to avoid allocation where possible, by splitting processes more finely. Where you cannot, you allocate by a physical relationship, such as mass or machine time, and only then by economic value. The choice should be written down, because a different rule gives a different number.
- **Purchased material.** Bar stock, sheet, granulate and bought-in components carry their own footprint from before your gate. It belongs inside a cradle-to-gate boundary, and it is often where your own data is thinnest.

## Primary data, secondary data and what the buyer checks

The Product Standard defines **primary data** as data from specific processes in the studied product's life cycle, and **secondary data** as data that is not. It requires companies to collect primary data for all processes under their own ownership or control. For a subcontractor that means your own machining, pressing, moulding, heat treatment, painting or assembly: the energy and materials those steps actually used.

For everything upstream you will often rely on secondary data, such as an emission factor for a steel grade or for a supplier's region, until your own suppliers send their numbers.

The standard also names five ways to judge data quality: technological, geographical and temporal representativeness, completeness and reliability. For significant processes, it requires a descriptive statement on the data sources and data quality. In practice, a careful buyer will ask what each part of your number rests on, not only for the number itself.

![A flow from a buyer's request for the PCF of one part number. The request fixes two things: a cradle-to-gate boundary and a unit of one piece or one kilogram. The number rests on primary data from your own processes and secondary data for upstream inputs. What goes back is the number with its boundary, unit, method, process map, allocation rule and the source and date of each input. A red path marks a number sent alone, which is hard to use downstream.](part-level-pcf-what-buyers-ask.svg)

## What to send back

A footprint that can be used downstream carries more than one value. Before you answer, have these ready:

- The **boundary**: cradle-to-gate, and where your gate is.
- The **unit**: per piece, per kilogram, or another reference flow the buyer named.
- The **method** you followed: the Product Standard, ISO 14067, or the buyer's own rules.
- A **process map**: the steps you counted. The Product Standard asks for the attributable processes to be reported this way.
- The **allocation rule** for shared processes.
- For each significant input, whether the data is **primary or secondary**, its source and its date.

A number without these is hard for the buyer to use. A number with them can be updated when a supplier sends better data.

## Where this leaves the bill of materials

The cradle-to-gate footprint of a part starts from the same input as a material declaration: the bill of materials, with a material and a mass for each line. Eco360 reads a bill of materials in whatever shape it left your ERP and prepares part-level IMDS, REACH SVHC, RoHS and PCF data from it, with a confidence tier on every figure. If you want to see that on one of your own files, [send us one bill of materials](/#platform).
