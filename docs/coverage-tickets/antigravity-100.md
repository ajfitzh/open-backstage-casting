# Antigravity coverage tickets: 100% line coverage

Baseline on `main` @ `cb5825a4`, Node 24, `npm run test:coverage`: **84.80% lines, 78.38% branches, 83.76% functions**.

Files in the coverage table under 100% lines: **164**. Uncovered line count from the reported ranges: **10833**.

Paste one ticket at a time into Antigravity. Each ticket is self-contained. Run tickets in order. Later tickets assume earlier ones may already have landed, but each ticket still names its own files and ranges from this baseline.

Node's coverage table can attribute some executed lines to the wrong source line under `tsx`. If a function is covered and the table still lists its lines, say so in the PR instead of adding ignores.

No coverage ignores are pre-approved. Add a narrow `/* node:coverage ignore next */` only after a ticket proves a specific executable line is unreachable without an app change, and list that line in the PR.

## Inventory: every coverage-table file under 100% lines

| File | Line % | Branch % | Func % | Uncovered lines | Uncovered ranges |
| --- | ---: | ---: | ---: | ---: | --- |
| `app/lib/db/operations-repo.ts` | 30.37 | 50.00 | 25.45 | 1286 | 33-34 51-52 59-60 72 113-114 117-121 127-129 132-140 165-166 169-180 182-206 228-234 237-286 308 311-317 322-371 377-391 395-413 432-434 438-441 460-461 478-480 483-492 513-555 559-582 584-617 622-641 646-693 696-736 740-753 756-815 818-848 853-877 881-903 907-932 935-941 945-967 987-994 1051 1055-1098 1102-1109 1113-1258 1262-1299 1302-1370 1376-1395 1398-1481 1484-1508 1511-1551 1554-1589 1594-1635 1667-1705 1707-1736 |
| `app/lib/db/wardrobe-academy-repo.ts` | 26.57 | 66.67 | 15.71 | 1003 | 34 37-38 41-42 46 62-63 75-89 113-117 166-169 175-204 207-209 223-268 272-299 303-344 346-370 375-396 399-424 428-445 448-470 474-566 569-624 628-667 670-703 709-731 734-764 767-808 814-846 848-882 884-940 943-960 963-997 1000-1006 1009-1033 1035-1074 1076-1118 1121-1179 1182-1198 1200-1219 |
| `app/lib/db/phase3-repo.ts` | 20.05 | 78.57 | 20.00 | 945 | 20-22 30 37 44-45 72-141 145-180 183-191 194-261 265-320 324-629 633-678 683-747 752-781 784-814 816-831 837-890 893-960 966-982 986-1046 1051-1055 |
| `app/lib/db/phase2-repo.ts` | 16.74 | 80.00 | 14.29 | 905 | 25 29 35 63-65 68-70 75-199 201-241 246-291 294-332 336-376 379-387 391-424 427-457 459-508 511-708 711-796 798-866 871-926 930-988 990-1001 |
| `app/lib/db/casting-repo.ts` | 37.16 | 52.54 | 42.19 | 832 | 21-22 29 72-75 77-82 93 97-99 135 137-145 149-183 221 224-229 258 262-317 363-364 368-401 404-562 564-569 572-598 602-614 617-628 632-657 660-677 681-786 791-906 910-953 956-965 1008 1052 1084-1147 1152-1212 1216-1221 |
| `app/lib/db/tickets-repo.ts` | 26.19 | 63.64 | 41.18 | 758 | 14 73-75 77-94 97-99 102-233 237-368 372-413 416-435 487-569 577-581 596-597 619-801 803-806 809-843 849-937 940-945 |
| `app/lib/db/audition-panel-repo.ts` | 25.24 | 83.33 | 62.96 | 625 | 61 64-69 80-334 337-466 469-498 501-526 529-558 568-615 621-641 645-690 695-715 719-729 |
| `app/lib/db/core-repo.ts` | 38.05 | 40.00 | 40.00 | 464 | 20-25 37-38 42-44 51-52 97-111 114-163 169-176 202-204 219-220 230-233 244-269 321-325 328-340 354-421 449 459-483 488-525 530-620 624-661 663-686 690-720 723-731 |
| `app/lib/db/productions-repo.ts` | 51.01 | 65.52 | 50.00 | 339 | 23-24 35-36 44 69-74 77-80 82-84 186-209 220-223 263-265 267-268 296-298 348-350 353-372 402-456 460-471 474-493 496-527 532-557 561-579 582-605 610-630 634-654 661-692 |
| `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts` | 89.44 | 80.39 | 92.41 | 330 | 18 356-360 364 417 433-434 452 465-466 470-480 486 489-494 497-498 637-638 669-670 709-726 729-738 745-750 771-773 783-786 798-803 812-817 820-821 824-827 833-856 883-898 915-916 980-982 997-998 1008 1023 1041 1070-1071 1185-1194 1202 1290 1546-1550 1597 1636 1721-1726 1754-1759 1761-1765 1794-1796 1807 1818-1820 1824-1825 1939 2021-2025 2042-2043 2056-2058 2236 2252-2271 2333-2334 2341-2349 2363-2384 2387-2458 |
| `app/lib/family-ledger-helpers.ts` | 82.91 | 85.88 | 93.62 | 153 | 18 34-35 120 197-199 210-211 467-595 602-616 |
| `app/lib/db/station-pairing-repo.ts` | 79.31 | 79.49 | 92.68 | 120 | 20 151 164-167 169 191-193 355-404 406-460 485-489 |
| `app/lib/present-sync-helpers.ts` | 90.30 | 69.05 | 84.31 | 100 | 40 143 150-152 185 212 216-218 252-257 293 360 367-381 401 409-410 414 420-428 483-490 493 509-510 512-521 527-532 540-543 593-594 612 614-633 |
| `app/lib/worship-presenter-helpers.ts` | 93.98 | 73.54 | 82.40 | 96 | 25 49 163-165 177-179 184-188 190-194 274 282-285 290-292 312-313 367 419-424 471 489 491 514 558 587 618 623 636 729-731 734 760 765-767 774 778-783 799 867-872 879-880 889-890 908 1018-1042 |
| `app/components/script/downloadScriptDocument.ts` | 74.03 | 83.33 | 87.50 | 80 | 59-90 96-135 185-186 203-205 239-241 |
| `app/lib/print-playbill-pdf.ts` | 94.51 | 65.56 | 83.93 | 80 | 53-54 91-97 203-208 266 283 314 370-377 381-383 404 413 419-421 425-427 433-435 452 511-516 525-527 647 708-709 721-737 932-935 1034-1039 |
| `app/lib/db/cast-size-repo.ts` | 37.19 | 90.00 | 40.00 | 76 | 32 39-42 44-68 71-94 98-119 |
| `app/lib/script-coldread.ts` | 90.97 | 72.57 | 84.38 | 76 | 41 44 49 52-53 58 173 176-177 182 187-188 400-401 419-421 437-438 460-464 480-481 489-491 495-498 516-518 532-537 573 579-581 588-617 |
| `app/lib/show-archive-helpers.ts` | 95.64 | 81.82 | 86.96 | 63 | 41-42 44 63 194 206 230-231 281-282 443-444 524 811 813 830-840 847-848 920-936 955-972 |
| `app/lib/musicxml-sync.ts` | 94.06 | 65.16 | 86.79 | 56 | 28 115-117 160-161 190-193 217-228 252-253 312 348-349 402 541 546 560 606 672-674 676-680 683-698 |
| `app/lib/script-pdf-ingestion.ts` | 96.35 | 83.28 | 84.72 | 56 | 31-39 58 61 274-276 291-292 573-577 579-582 775-776 826-828 885-890 894-896 900 914 1057-1071 |
| `app/lib/spaces-media.ts` | 90.52 | 89.01 | 84.21 | 56 | 19-21 36-37 49-50 162-164 195 239 305-306 329 385 393-406 411-430 434-439 |
| `app/lib/blocking-script.ts` | 91.55 | 75.81 | 88.57 | 55 | 62-63 90 98-99 103-105 109-110 117 267-272 279-284 290-291 386-395 429-432 456-465 469-474 |
| `app/api/tickets/apple-pay-intent/route.ts` | 77.33 | 60.00 | 47.06 | 51 | 43-46 72 82-108 113-124 130-132 141-143 169 |
| `app/api/classes/checkout/route.ts` | 64.49 | 53.33 | 88.89 | 49 | 28-29 44-46 48-50 54-61 63-68 70-85 87-97 |
| `app/lib/digital-playbill-helpers.ts` | 95.30 | 73.72 | 87.93 | 47 | 39-40 202-207 237 327-330 340-342 353 365-366 391 396-399 425 529-538 561-562 625 692-700 |
| `app/lib/mobile-bearer.ts` | 87.73 | 72.22 | 82.76 | 47 | 57 97-98 121 127-150 232-239 255 262-264 288 328-333 |
| `app/lib/quick-change-helpers.ts` | 90.69 | 67.97 | 93.75 | 47 | 19 224 236-237 248 269-300 303 307 364-371 |
| `app/api/intercom/token/handle-post.ts` | 88.75 | 76.09 | 75.00 | 46 | 80-81 90-91 102-104 157-182 189-190 203 207-209 224-226 228 299-301 |
| `app/lib/db/script-ingestion-repo.ts` | 89.30 | 53.66 | 80.00 | 46 | 50-53 55-57 71-73 135 143-145 205-206 208 210-236 294 303 |
| `app/lib/foh-lobby-helpers.ts` | 95.43 | 78.26 | 91.38 | 46 | 129-130 151-152 162-165 173 201-205 210 280-282 349 363-365 423-424 431 453 516-517 531 644-645 721-735 |
| `app/lib/osc-bridge-helpers.ts` | 84.14 | 82.09 | 88.89 | 46 | 50 62 79 81-83 85-88 110-113 121-143 237-245 |
| `app/lib/tech-roster-helpers.ts` | 88.67 | 76.06 | 80.00 | 46 | 46-47 52 68-69 104-137 287-293 |
| `app/lib/stage-clock-helpers.ts` | 84.23 | 61.25 | 88.00 | 44 | 62-64 71 92-95 106-108 129-132 144 168-169 182-184 225-227 231-240 242 249-257 |
| `app/lib/volunteer-shifts-helpers.ts` | 94.75 | 73.30 | 87.23 | 44 | 40 47 49 139-140 153-154 230 294-302 421-422 532-533 554 558-563 592-593 605-618 |
| `app/lib/preset-deck-helpers.ts` | 89.09 | 71.88 | 73.33 | 42 | 81-110 113-116 223 273-279 |
| `app/lib/sms.ts` | 80.93 | 78.46 | 81.48 | 41 | 18-19 38 105 107-109 118-147 178-181 |
| `app/api/productions/[productionId]/script/upload/route.ts` | 84.31 | 74.14 | 68.75 | 40 | 16 69-70 113 137-140 159 185-214 227 |
| `app/lib/duplicate-hygiene.ts` | 96.63 | 90.56 | 88.73 | 40 | 197-198 204-208 214-221 341-344 564-567 740 827-828 850-863 |
| `app/lib/blocking-export.ts` | 96.11 | 56.14 | 90.70 | 39 | 33 63-64 166 173-175 303 320-324 338 347 429 438-439 482-486 490-491 499-501 784-794 |
| `app/lib/parent-qa-helpers.ts` | 92.78 | 76.47 | 92.00 | 38 | 22 25 136 194 292-298 313-315 341-342 369-374 429-444 |
| `app/lib/apple-auth.ts` | 82.61 | 53.57 | 77.78 | 36 | 31 47 67 70-72 74 98-112 114-121 154 157-158 180-182 |
| `app/lib/station-pairing.ts` | 91.78 | 51.28 | 73.91 | 35 | 64-65 68-69 79-80 103 109 113 135-138 146-147 150-153 167 175 188 196 202-203 207-209 232-234 278-279 283-284 |
| `app/lib/show-week-types.ts` | 84.26 | 82.35 | 78.13 | 34 | 32 65-67 71-80 161-167 171-183 |
| `app/lib/upload-policy.ts` | 90.93 | 71.43 | 95.45 | 33 | 32 95-102 149 180 185-186 188-189 197-198 208-209 274-275 291-292 333-342 |
| `app/lib/daily-call-helpers.ts` | 94.02 | 63.49 | 96.55 | 32 | 28-29 124 126-138 154-156 172-173 182-184 186-187 189-190 245-246 308 414 |
| `app/lib/script-vocal-practice.ts` | 95.66 | 80.39 | 92.00 | 32 | 44 201-204 243-244 445-446 476-483 514-528 |
| `app/lib/station-lifecycle.ts` | 86.44 | 74.19 | 100.00 | 32 | 64-68 71-78 126-131 174 176-178 181-182 205-208 210-212 |
| `app/lib/messaging-helpers.ts` | 91.99 | 76.77 | 91.18 | 31 | 20 64-70 93-94 103-104 156-158 283-291 303-309 |
| `app/lib/print-playbill-helpers.ts` | 96.88 | 82.56 | 92.11 | 31 | 36 45 110 195 401-402 410-411 493-495 514-516 585-589 611 613 625 687-695 |
| `app/lib/rental-crm-helpers.ts` | 93.06 | 81.73 | 72.73 | 31 | 41 43-44 46 125-128 139-143 215-217 220-221 223-224 297-300 339-345 |
| `app/lib/script-revision-helpers.ts` | 93.48 | 58.77 | 89.13 | 30 | 23-24 40 276-277 321-334 373-383 |
| `app/api/billing/checkout/route.ts` | 66.28 | 50.00 | 88.89 | 29 | 35-38 40-42 44-47 54 56 62-73 76-79 |
| `app/lib/script-cue-helpers.ts` | 91.59 | 63.64 | 80.49 | 29 | 23 43 184-192 206 217 224-226 251-252 277 289-298 |
| `app/lib/scripture-helpers.ts` | 94.51 | 60.78 | 100.00 | 29 | 136-139 143 278-287 333-334 353-361 404-406 |
| `app/lib/nav-helpers.ts` | 98.17 | 89.83 | 89.29 | 27 | 28 58 89 128-132 873 938-941 1010-1023 |
| `app/lib/ticketing-integrity.ts` | 83.13 | 92.31 | 75.00 | 27 | 12 42-44 89-90 105-110 114-128 |
| `app/[tenant]/(main)/production/[id]/blocking/pov-camera-math.ts` | 95.68 | 92.79 | 89.29 | 26 | 31-32 190 473-495 |
| `app/lib/playbill-pdf.ts` | 94.15 | 72.88 | 100.00 | 24 | 146 152 160-161 163-171 188-191 243-248 308 |
| `app/lib/script-loader.ts` | 92.48 | 80.43 | 93.10 | 24 | 65 141-144 259-277 |
| `app/lib/prop-inventory-helpers.ts` | 90.98 | 76.12 | 78.57 | 23 | 105-110 118 204-205 223-236 |
| `app/lib/action-input-schemas.ts` | 97.29 | 95.00 | 18.48 | 22 | 54 86 110-111 120 128-129 170 209-214 217-224 |
| `app/lib/venue-market-distance.ts` | 95.24 | 72.83 | 81.25 | 22 | 25-26 45 156-158 162-164 167-169 174 179-180 348-349 353-357 |
| `app/lib/compliance-helpers.ts` | 89.39 | 80.33 | 89.47 | 21 | 30-34 83-86 161-172 |
| `app/lib/script-memorization.ts` | 95.67 | 89.09 | 90.70 | 21 | 39 222-231 361-370 |
| `app/lib/season-planner-helpers.ts` | 91.95 | 70.73 | 72.73 | 21 | 19 40-41 64-66 114-117 173 210-211 214-221 |
| `app/api/checkout/route.ts` | 86.67 | 65.45 | 100.00 | 20 | 71-74 81-82 85 98-99 103-106 110-111 115 121-124 |
| `app/lib/ops-alerts.ts` | 91.45 | 88.41 | 88.00 | 20 | 34 126-131 134-136 175-184 |
| `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts` | 94.99 | 62.50 | 97.50 | 19 | 85-86 135 139 155-157 163-165 180-185 205-206 294 |
| `app/lib/p0-auth.ts` | 94.52 | 90.71 | 94.00 | 19 | 52-53 95-97 137-138 220-221 291-300 |
| `app/lib/audition-workflow-helpers.ts` | 92.62 | 80.85 | 89.47 | 18 | 66-68 71 158 198-206 209-212 |
| `app/lib/blocking-motion.ts` | 83.93 | 82.35 | 56.52 | 18 | 25-27 30 51-56 88 106-112 |
| `app/lib/midi-player.ts` | 97.24 | 80.45 | 95.74 | 18 | 66-67 78 98-100 154 342-344 350-352 360 405 447-449 |
| `app/lib/rental-order-helpers.ts` | 97.12 | 65.66 | 85.11 | 18 | 29-30 53 195 204 230-231 350 430-439 |
| `app/lib/rental-billing-helpers.ts` | 95.56 | 50.00 | 88.46 | 17 | 84 242-245 250-253 276-277 280 328-332 |
| `app/lib/run-of-show-helpers.ts` | 94.89 | 58.02 | 92.86 | 17 | 25-26 78-79 97-98 100-101 125 227 254-260 |
| `app/lib/traffic-flow.ts` | 96.82 | 84.21 | 77.14 | 17 | 43 45 51 53 240 249 253 384-393 |
| `app/lib/db/shifts-repo.ts` | 95.31 | 76.92 | 96.88 | 16 | 15-16 30-31 253 280-282 328-335 |
| `app/lib/text-hygiene.ts` | 97.53 | 89.38 | 94.37 | 16 | 10 27 267 402 410 437-438 508-516 |
| `app/api/billing/portal/route.ts` | 68.75 | 81.25 | 88.89 | 15 | 34-48 |
| `app/lib/choreo-motion-helpers.ts` | 98.99 | 86.52 | 82.93 | 15 | 57-58 194-196 200 202 902-909 |
| `app/lib/script-rehearsal.ts` | 94.57 | 87.21 | 94.59 | 15 | 25-26 70 152-156 268-271 274-276 |
| `app/lib/batch8-finish.ts` | 88.71 | 75.51 | 100.00 | 14 | 44-46 48-54 99-100 115-116 |
| `app/lib/permissions.ts` | 95.53 | 98.13 | 94.12 | 14 | 39 129-133 264-271 |
| `app/lib/show-playback.ts` | 97.49 | 75.00 | 95.83 | 14 | 162-166 238-243 280 346-347 |
| `app/lib/show-switcher-helpers.ts` | 91.03 | 83.87 | 88.00 | 14 | 92-102 115-117 |
| `app/lib/ticketing-helpers.ts` | 92.86 | 73.85 | 95.65 | 14 | 14-15 106-107 124-126 149 175-180 |
| `app/lib/auth-rate-limit.ts` | 93.78 | 85.96 | 100.00 | 12 | 27 133-139 160 180-182 |
| `app/lib/committee-matcher.ts` | 97.90 | 86.09 | 87.18 | 12 | 58 94-95 290-292 364 369-373 |
| `app/lib/donations-helpers.ts` | 95.16 | 84.27 | 95.83 | 12 | 184-195 |
| `app/lib/action-schemas.ts` | 99.15 | 96.99 | 76.39 | 11 | 21 50 126-127 130 132-133 153 235-237 |
| `app/lib/features-helpers.ts` | 96.13 | 77.14 | 96.88 | 11 | 104-105 204-205 229-235 |
| `app/lib/present-audio-engine.ts` | 96.23 | 80.52 | 96.77 | 11 | 104 135 156-161 196-198 |
| `app/lib/script-helpers.ts` | 96.07 | 72.90 | 96.67 | 11 | 65 70 133-135 210-215 |
| `app/lib/seat-picker-helpers.ts` | 93.37 | 75.00 | 96.67 | 11 | 51 129-131 135-136 146-150 |
| `app/lib/workspace-handoff.ts` | 93.25 | 72.73 | 94.74 | 11 | 55-60 73 97-98 124-125 |
| `app/lib/apns-dispatch.ts` | 98.00 | 88.04 | 88.64 | 10 | 129-134 205 457-459 |
| `app/lib/audition-prefill.ts` | 86.11 | 71.88 | 100.00 | 10 | 54-60 67 71-72 |
| `app/lib/captions-helpers.ts` | 93.98 | 69.81 | 100.00 | 10 | 117-118 148-155 |
| `app/lib/cast-size.ts` | 92.42 | 95.45 | 100.00 | 10 | 12-13 106-113 |
| `app/lib/venue-lease-helpers.ts` | 95.22 | 73.75 | 91.30 | 10 | 77 94-95 162 172-177 |
| `app/lib/db/donors-repo.ts` | 96.74 | 78.57 | 100.00 | 9 | 229 235-242 |
| `app/lib/parent-hub-helpers.ts` | 98.04 | 91.25 | 100.00 | 9 | 319-327 |
| `app/lib/phase3-helpers.ts` | 95.14 | 67.27 | 100.00 | 9 | 19-20 158-164 |
| `app/lib/script-draft-state.ts` | 95.79 | 77.50 | 96.30 | 9 | 54 123-124 127 183 196-199 |
| `app/lib/script-structure-validation.ts` | 96.74 | 82.61 | 93.33 | 9 | 91-93 213-215 271-273 |
| `app/lib/people-merge-helpers.ts` | 97.14 | 82.86 | 95.45 | 8 | 20 135 226 235-239 |
| `app/lib/phase2-helpers.ts` | 95.21 | 80.36 | 94.44 | 8 | 22 61-64 152-154 |
| `app/lib/reporting-helpers.ts` | 97.30 | 69.70 | 95.24 | 8 | 15 194 226-231 |
| `app/lib/schemas/casting.ts` | 96.68 | 53.03 | 84.00 | 8 | 73 129 139 188 228-231 |
| `app/lib/shift-check-in.ts` | 93.98 | 77.78 | 100.00 | 8 | 43-44 53 56 91 107-109 |
| `app/lib/baserow.ts` | 96.90 | 78.70 | 98.61 | 7 | 36-42 |
| `app/lib/person-email.ts` | 96.30 | 89.23 | 100.00 | 7 | 122-128 |
| `app/lib/script-document-editing.ts` | 97.87 | 90.32 | 96.15 | 7 | 110-114 260-261 |
| `app/lib/audition-slot-planner.ts` | 92.41 | 66.67 | 100.00 | 6 | 38-39 49-51 59 |
| `app/lib/cache-tags.ts` | 89.47 | 93.10 | 94.74 | 6 | 28-33 |
| `app/lib/mic-plot-helpers.ts` | 98.28 | 77.92 | 93.10 | 6 | 21-22 41-42 233-234 |
| `app/lib/org-modules.ts` | 95.77 | 85.37 | 91.67 | 6 | 21 136-140 |
| `app/lib/parent-theme.ts` | 95.56 | 90.00 | 95.45 | 6 | 17 126-130 |
| `app/lib/spaces-private.ts` | 96.03 | 80.70 | 93.33 | 6 | 50 118 128 135-137 |
| `app/lib/tv-stage-feed.ts` | 96.00 | 95.12 | 100.00 | 6 | 16-18 142-144 |
| `app/[tenant]/(main)/production/[id]/blocking/demo-she-stoops.ts` | 99.71 | 80.00 | 100.00 | 5 | 24 77 234 1354-1355 |
| `app/lib/audition-draft.ts` | 90.00 | 88.00 | 100.00 | 5 | 38-42 |
| `app/lib/audition-email.ts` | 97.71 | 64.29 | 100.00 | 5 | 209-213 |
| `app/lib/family-profile.ts` | 93.83 | 64.29 | 100.00 | 5 | 64 68-69 78-79 |
| `app/lib/household-eligibility.ts` | 98.14 | 69.77 | 100.00 | 5 | 70 155 174 220-221 |
| `app/lib/message-reactions.ts` | 96.18 | 86.67 | 76.92 | 5 | 36 86-87 108-109 |
| `app/lib/script-speech.ts` | 97.55 | 84.62 | 100.00 | 5 | 21-22 61-62 114 |
| `app/lib/tenant-config.ts` | 96.91 | 84.15 | 92.31 | 5 | 16-17 97-98 120 |
| `app/lib/tenant-server.ts` | 93.15 | 93.33 | 73.33 | 5 | 28-31 39 |
| `app/lib/tenant-utils.ts` | 97.11 | 83.16 | 100.00 | 5 | 164-165 171-173 |
| `app/lib/three-jolly-pigeons-song.ts` | 97.87 | 93.75 | 92.86 | 5 | 42-43 213-215 |
| `app/api/v1/shifts/[grantId]/accept/route.ts` | 93.10 | 80.00 | 88.89 | 4 | 17-18 57-58 |
| `app/api/v1/shifts/[grantId]/drop/route.ts` | 93.10 | 85.71 | 88.89 | 4 | 17-18 57-58 |
| `app/lib/family-hub-check-in.ts` | 98.13 | 86.67 | 100.00 | 4 | 205-208 |
| `app/lib/schemas/schedule.ts` | 95.35 | 68.42 | 82.35 | 4 | 32 74-76 |
| `app/lib/stage-zones.ts` | 96.67 | 84.00 | 76.92 | 4 | 78-81 |
| `app/lib/api-observability.ts` | 95.00 | 82.76 | 100.00 | 3 | 40-41 54 |
| `app/lib/batch9.ts` | 96.59 | 78.38 | 100.00 | 3 | 45 51 56 |
| `app/lib/dialogue-clock.ts` | 96.59 | 93.02 | 89.47 | 3 | 19-21 |
| `app/lib/label-pdf.ts` | 97.54 | 68.42 | 100.00 | 3 | 59-61 |
| `app/lib/mobile-intercom.ts` | 95.24 | 90.00 | 100.00 | 3 | 20 41-42 |
| `app/lib/notification-preferences.ts` | 94.92 | 91.67 | 90.91 | 3 | 23 35 51 |
| `app/lib/performance-date.ts` | 96.88 | 90.91 | 100.00 | 3 | 94-96 |
| `app/lib/script-document-validation.ts` | 98.51 | 91.30 | 100.00 | 3 | 97 193-194 |
| `app/lib/test-scenarios-http.ts` | 87.50 | 94.12 | 100.00 | 3 | 17-19 |
| `app/lib/auditions-projection.ts` | 97.01 | 86.67 | 100.00 | 2 | 66-67 |
| `app/lib/batch6-finish.ts` | 97.59 | 82.22 | 100.00 | 2 | 47 58 |
| `app/lib/db/role-helpers.ts` | 99.19 | 84.44 | 100.00 | 2 | 112 187 |
| `app/lib/media-presign.ts` | 97.01 | 70.00 | 100.00 | 2 | 41 44 |
| `app/lib/phase4-helpers.ts` | 96.55 | 92.59 | 89.47 | 2 | 38-39 |
| `app/lib/public-audition-upload-client.ts` | 97.73 | 84.21 | 100.00 | 2 | 72 88 |
| `app/lib/runner-alerts.ts` | 96.72 | 89.29 | 100.00 | 2 | 20 38 |
| `app/lib/script-validation-primitives.ts` | 98.74 | 96.43 | 100.00 | 2 | 101-102 |
| `app/lib/test-scenarios-gate.ts` | 97.50 | 95.45 | 86.36 | 2 | 13-14 |
| `app/lib/upload-validation.ts` | 97.65 | 83.78 | 100.00 | 2 | 78-79 |
| `app/lib/auth-guard.ts` | 99.12 | 77.08 | 89.47 | 1 | 53 |
| `app/lib/batch7-finish.ts` | 98.91 | 90.70 | 100.00 | 1 | 85 |
| `app/lib/calendar-ics.ts` | 97.56 | 91.67 | 100.00 | 1 | 25 |
| `app/lib/gallery-projection.ts` | 96.88 | 92.86 | 100.00 | 1 | 24 |
| `app/lib/mailbox-attachments.ts` | 97.83 | 78.95 | 100.00 | 1 | 46 |
| `app/lib/qa-class-catalog.ts` | 99.60 | 83.33 | 100.00 | 1 | 13 |
| `app/lib/scenario-clock.ts` | 98.04 | 96.30 | 78.57 | 1 | 16 |
| `app/lib/script-music-validation.ts` | 99.28 | 88.24 | 100.00 | 1 | 29 |

## Ticket 1 — Coverage: blocking math and blocking helpers leftovers

Estimated uncovered lines: 487

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: blocking math and blocking helpers leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts` — 330 uncovered lines, 89.44% lines. Ranges: 18 356-360 364 417 433-434 452 465-466 470-480 486 489-494 497-498 637-638 669-670 709-726 729-738 745-750 771-773 783-786 798-803 812-817 820-821 824-827 833-856 883-898 915-916 980-982 997-998 1008 1023 1041 1070-1071 1185-1194 1202 1290 1546-1550 1597 1636 1721-1726 1754-1759 1761-1765 1794-1796 1807 1818-1820 1824-1825 1939 2021-2025 2042-2043 2056-2058 2236 2252-2271 2333-2334 2341-2349 2363-2384 2387-2458
- `app/lib/blocking-script.ts` — 55 uncovered lines, 91.55% lines. Ranges: 62-63 90 98-99 103-105 109-110 117 267-272 279-284 290-291 386-395 429-432 456-465 469-474
- `app/lib/blocking-export.ts` — 39 uncovered lines, 96.11% lines. Ranges: 33 63-64 166 173-175 303 320-324 338 347 429 438-439 482-486 490-491 499-501 784-794
- `app/lib/blocking-motion.ts` — 18 uncovered lines, 83.93% lines. Ranges: 25-27 30 51-56 88 106-112
- `app/[tenant]/(main)/production/[id]/blocking/pov-camera-math.ts` — 26 uncovered lines, 95.68% lines. Ranges: 31-32 190 473-495
- `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts` — 19 uncovered lines, 94.99% lines. Ranges: 85-86 135 139 155-157 163-165 180-185 205-206 294
**Estimated uncovered lines:** 487
**Test file:** `tests/unit/blocking-coverage-sweep.test.ts`
**Cover:** Extend existing blocking unit tests if a closer file already exists; otherwise create the file above. Cover remaining branches only. Do not restore deleted blocking-math exports.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 2 — Coverage: phase2 family hub schedule and conflicts

Estimated uncovered lines: 471

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: phase2 family hub schedule and conflicts` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/phase2-repo.ts` lines 520-1087
**Uncovered lines in this slice (from main @ coverage run):** 471
**Uncovered ranges in this slice:** 520-708 711-796 798-866 871-926 930-988 990-1001
**Test file:** create `tests/unit/phase2-repo-family.test.ts`
**Cover:** Cover `getFamilyHubRehearsalSchedulePg`, `getFamilyConflictsPg`, `submitFamilyConflictPg`, `updateFamilyConflictPg`, and `withdrawFamilyConflictPg`. Schedule rows are nested `{ prod, venueName }`; conflict rows are nested `{ conflict, person, event, prod }`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 3 — Coverage: audition-panel deck and judge ballots

Estimated uncovered lines: 465

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: audition-panel deck and judge ballots` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/audition-panel-repo.ts` lines 1-545
**Uncovered lines in this slice (from main @ coverage run):** 465
**Uncovered ranges in this slice:** 61 64-69 80-334 337-466 469-498 501-526 529-545
**Test file:** create `tests/unit/audition-panel-deck.test.ts`
**Cover:** Cover `getAuditionDeckDataPg` and `saveJudgeBallotPg`, including missing org and empty deck branches.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 4 — Coverage: phase3 venue explorer and seats

Estimated uncovered lines: 464

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: phase3 venue explorer and seats` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/phase3-repo.ts` lines 380-862
**Uncovered lines in this slice (from main @ coverage run):** 464
**Uncovered ranges in this slice:** 380-629 633-678 683-747 752-781 784-814 816-831 837-862
**Test file:** create `tests/unit/phase3-repo-venues.test.ts`
**Cover:** Cover `getVenueExplorerBundlePg`, `listVenueSeatsPg`, `saveVenueSeatsPg`, and `listInventoryForQrLabelsPg`.
**Skip:** Do not test deleted export `getVenueExplorerDataPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 5 — Coverage: tickets-repo box office, performances, and seating

Estimated uncovered lines: 441

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tickets-repo box office, performances, and seating` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/tickets-repo.ts` lines 1-615
**Uncovered lines in this slice (from main @ coverage run):** 441
**Uncovered ranges in this slice:** 14 73-75 77-94 97-99 102-233 237-368 372-413 416-435 487-569 577-581 596-597
**Test file:** create `tests/unit/tickets-repo-boxoffice.test.ts`
**Cover:** Cover `listPublicBoxOfficePg`, `getBoxOfficeDashboardPg`, `createPerformancePg`, `updatePerformancePg`, `getPerformanceForCheckoutPg`, and `getPerformanceSeatingMapPg`. Dashboard order rows need a real `createdAt` Date.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 6 — Coverage: phase2 door sales, orders, and promo codes

Estimated uncovered lines: 434

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: phase2 door sales, orders, and promo codes` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/phase2-repo.ts` lines 1-519
**Uncovered lines in this slice (from main @ coverage run):** 434
**Uncovered ranges in this slice:** 25 29 35 63-65 68-70 75-199 201-241 246-291 294-332 336-376 379-387 391-424 427-457 459-508 511-519
**Test file:** create `tests/unit/phase2-repo-boxoffice.test.ts`
**Cover:** Cover `sellDoorTicketsPg`, `cancelTicketOrderPg`, `getOrderForResendPg`, `listPromoCodesPg`, `createPromoCodePg`, `togglePromoCodePg`, `validatePromoCodePg`, and `updateAssignmentCastTrackPg`. Include sold-out, missing performance, and invalid promo branches.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 7 — Coverage: wardrobe-academy garments and equipment

Estimated uncovered lines: 431

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: wardrobe-academy garments and equipment` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/wardrobe-academy-repo.ts` lines 765-1366
**Uncovered lines in this slice (from main @ coverage run):** 431
**Uncovered ranges in this slice:** 767-808 814-846 848-882 884-940 943-960 963-997 1000-1006 1009-1033 1035-1074 1076-1118 1121-1179 1182-1198 1200-1219
**Test file:** create `tests/unit/wardrobe-academy-inventory.test.ts`
**Cover:** Cover garment list/get/checkout/return/create/update/delete and equipment list/get/create/status/delete plus `getCheckoutPickerOptionsPg`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 8 — Coverage: script download, cold read, and script leftovers

Estimated uncovered lines: 409

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: script download, cold read, and script leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/components/script/downloadScriptDocument.ts` — 80 uncovered lines, 74.03% lines. Ranges: 59-90 96-135 185-186 203-205 239-241
- `app/lib/script-coldread.ts` — 76 uncovered lines, 90.97% lines. Ranges: 41 44 49 52-53 58 173 176-177 182 187-188 400-401 419-421 437-438 460-464 480-481 489-491 495-498 516-518 532-537 573 579-581 588-617
- `app/lib/script-pdf-ingestion.ts` — 56 uncovered lines, 96.35% lines. Ranges: 31-39 58 61 274-276 291-292 573-577 579-582 775-776 826-828 885-890 894-896 900 914 1057-1071
- `app/lib/script-vocal-practice.ts` — 32 uncovered lines, 95.66% lines. Ranges: 44 201-204 243-244 445-446 476-483 514-528
- `app/lib/script-revision-helpers.ts` — 30 uncovered lines, 93.48% lines. Ranges: 23-24 40 276-277 321-334 373-383
- `app/lib/script-cue-helpers.ts` — 29 uncovered lines, 91.59% lines. Ranges: 23 43 184-192 206 217 224-226 251-252 277 289-298
- `app/lib/script-loader.ts` — 24 uncovered lines, 92.48% lines. Ranges: 65 141-144 259-277
- `app/lib/script-memorization.ts` — 21 uncovered lines, 95.67% lines. Ranges: 39 222-231 361-370
- `app/lib/script-rehearsal.ts` — 15 uncovered lines, 94.57% lines. Ranges: 25-26 70 152-156 268-271 274-276
- `app/lib/db/script-ingestion-repo.ts` — 46 uncovered lines, 89.30% lines. Ranges: 50-53 55-57 71-73 135 143-145 205-206 208 210-236 294 303
**Estimated uncovered lines:** 409
**Test file:** `tests/unit/script-coverage-sweep.test.ts`
**Cover:** Extend the existing script unit tests where they already import the module (`tests/unit/script-pdf-ingestion.test.ts`, `tests/unit/script-viewer.test.ts`). Cover remaining branches only. For `script-ingestion-repo.ts`, use `installDbCache` and cover the remaining persist/load branches.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 9 — Coverage: presenter, playbill, and print leftovers

Estimated uncovered lines: 378

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: presenter, playbill, and print leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/present-sync-helpers.ts` — 100 uncovered lines, 90.3% lines. Ranges: 40 143 150-152 185 212 216-218 252-257 293 360 367-381 401 409-410 414 420-428 483-490 493 509-510 512-521 527-532 540-543 593-594 612 614-633
- `app/lib/worship-presenter-helpers.ts` — 96 uncovered lines, 93.98% lines. Ranges: 25 49 163-165 177-179 184-188 190-194 274 282-285 290-292 312-313 367 419-424 471 489 491 514 558 587 618 623 636 729-731 734 760 765-767 774 778-783 799 867-872 879-880 889-890 908 1018-1042
- `app/lib/print-playbill-pdf.ts` — 80 uncovered lines, 94.51% lines. Ranges: 53-54 91-97 203-208 266 283 314 370-377 381-383 404 413 419-421 425-427 433-435 452 511-516 525-527 647 708-709 721-737 932-935 1034-1039
- `app/lib/digital-playbill-helpers.ts` — 47 uncovered lines, 95.3% lines. Ranges: 39-40 202-207 237 327-330 340-342 353 365-366 391 396-399 425 529-538 561-562 625 692-700
- `app/lib/print-playbill-helpers.ts` — 31 uncovered lines, 96.88% lines. Ranges: 36 45 110 195 401-402 410-411 493-495 514-516 585-589 611 613 625 687-695
- `app/lib/playbill-pdf.ts` — 24 uncovered lines, 94.15% lines. Ranges: 146 152 160-161 163-171 188-191 243-248 308
**Estimated uncovered lines:** 378
**Test file:** `tests/unit/presenter-playbill-coverage.test.ts`
**Cover:** Cover remaining helper branches. PDF helpers may need small in-memory documents; do not write snapshot dumps.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 10 — Coverage: casting-repo reads and audition submit

Estimated uncovered lines: 359

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: casting-repo reads and audition submit` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/casting-repo.ts` lines 1-606
**Uncovered lines in this slice (from main @ coverage run):** 359
**Uncovered ranges in this slice:** 21-22 29 72-75 77-82 93 97-99 135 137-145 149-183 221 224-229 258 262-317 363-364 368-401 404-562 564-569 572-598 602-606
**Test file:** create `tests/unit/casting-repo-auditions.test.ts`
**Cover:** Cover `getAssignmentsPg`, `generateCastingRowsPg`, `getAuditionSlotsPg`, `getAuditioneesPg`, `getExistingAuditionsPg`, and `submitRealAuditionPg`. Assignment and auditionee queries return nested join rows.
**Skip:** Do not test deleted exports `getRolesPg`, `createCastAssignmentPg`, `updateCastAssignmentPg`, or `submitAuditionPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 11 — Coverage: casting-repo scores, bios, and role acceptance

Estimated uncovered lines: 341

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: casting-repo scores, bios, and role acceptance` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/casting-repo.ts` lines 607-1045
**Uncovered lines in this slice (from main @ coverage run):** 341
**Uncovered ranges in this slice:** 607-614 617-628 632-657 660-677 681-786 791-906 910-953 956-965 1008
**Test file:** create `tests/unit/casting-repo-acceptance.test.ts`
**Cover:** Cover `cancelAuditionPg`, `saveAuditionScorePg`, `saveStudentBioPg`, `saveCongratsAdPg`, `saveTicketsSoldPg`, `acceptRoleAndSignPg`, `getRoleAcceptanceEmailContextPg`, `getFamilySignedAgreementsPg`, `saveCheckInPg`, and `markAuditionPaidPg`. `saveTicketsSoldPg(tenant, studentId, productionId, tickets)`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 12 — Coverage: tickets-repo orders, fulfillment, and door scan

Estimated uncovered lines: 317

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tickets-repo orders, fulfillment, and door scan` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/tickets-repo.ts` lines 616-1027
**Uncovered lines in this slice (from main @ coverage run):** 317
**Uncovered ranges in this slice:** 619-801 803-806 809-843 849-937 940-945
**Test file:** create `tests/unit/tickets-repo-orders.test.ts`
**Cover:** Cover `createPendingTicketOrderPg`, `attachStripeSessionToOrderPg`, `fulfillTicketOrderPg`, `markTicketOrderEmailSentPg`, `getTicketOrderBySessionIdPg`, and `scanTicketAtDoorPg`. Include already-fulfilled and invalid scan branches.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 13 — Coverage: operations-repo roster, roles, and assignments

Estimated uncovered lines: 314

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: operations-repo roster, roles, and assignments` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/operations-repo.ts` lines 1148-1473
**Uncovered lines in this slice (from main @ coverage run):** 314
**Uncovered ranges in this slice:** 1148-1258 1262-1299 1302-1370 1376-1395 1398-1473
**Test file:** create `tests/unit/operations-repo-roster.test.ts`
**Cover:** Cover `getProductionClientPg`, `getRosterForShowClientPg`, `getRolesForShowClientPg`, `getAssignmentsForShowClientPg`, and `toggleWorkflowTagPg`. Join queries need nested mock rows (`assignment`, `person`, `role`) when the source destructures them.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 14 — Coverage: phase3 public classes and enrollment

Estimated uncovered lines: 302

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: phase3 public classes and enrollment` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/phase3-repo.ts` lines 1-379
**Uncovered lines in this slice (from main @ coverage run):** 302
**Uncovered ranges in this slice:** 20-22 30 37 44-45 72-141 145-180 183-191 194-261 265-320 324-379
**Test file:** create `tests/unit/phase3-repo-classes.test.ts`
**Cover:** Cover `listPublicClassesPg`, `findOrCreateClassStudentPg`, and `enrollStudentInClassPg`. `findOrCreateClassStudentPg` expects `{ studentName, studentEmail }`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 15 — Coverage: operations-repo assets, conflicts, and committees

Estimated uncovered lines: 297

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: operations-repo assets, conflicts, and committees` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/operations-repo.ts` lines 377-772
**Uncovered lines in this slice (from main @ coverage run):** 297
**Uncovered ranges in this slice:** 377-391 395-413 432-434 438-441 460-461 478-480 483-492 513-555 559-582 584-617 622-641 646-693 696-736 740-753 756-772
**Test file:** create `tests/unit/operations-repo-committees.test.ts`
**Cover:** Cover `getProductionAssetsPg`, `getProductionConflictsPg`, `getCommitteeDataPg`, `submitCommitteeReportPg`, `getCommitteeReportsPg`, `saveCommitteeAssignmentsPg`, `addCommitteeVolunteerPg`, `updateCommitteeVolunteerPg`, and `deleteCommitteeVolunteerPg`.
**Skip:** Do not test deleted export `createProductionAssetPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 16 — Coverage: wardrobe-academy classes and proposals

Estimated uncovered lines: 290

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: wardrobe-academy classes and proposals` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/wardrobe-academy-repo.ts` lines 1-465
**Uncovered lines in this slice (from main @ coverage run):** 290
**Uncovered ranges in this slice:** 34 37-38 41-42 46 62-63 75-89 113-117 166-169 175-204 207-209 223-268 272-299 303-344 346-370 375-396 399-424 428-445 448-465
**Test file:** create `tests/unit/wardrobe-academy-classes.test.ts`
**Cover:** Cover `getClassesPg`, `getProposalsClientPg`, `getClassRosterPg`, `getTeacherApplicantsClientPg`, `submitProposalPg`, `updateClassSyllabusPg`, `claimBountyPg`, `updateApplicantStatusPg`, `updateClassSchedulePg`, and `reviewClassProposalPg`. `getClassRosterPg` selects `{ person }` from an inner join, so mock enrollment rows must include `person`.
**Skip:** Do not test deleted exports `getClassByIdPg` or `getVenueLogisticsPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 17 — Coverage: productions-repo writes

Estimated uncovered lines: 285

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: productions-repo writes` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/productions-repo.ts` lines 347-692
**Uncovered lines in this slice (from main @ coverage run):** 285
**Uncovered ranges in this slice:** 348-350 353-372 402-456 460-471 474-493 496-527 532-557 561-579 582-605 610-630 634-654 661-692
**Test file:** create `tests/unit/productions-repo-writes.test.ts`
**Cover:** Cover `updatePersonProfilePg`, `updatePersonRolesPg`, `setProductionStatusPg`, `createProductionPg`, `createAuditionSlotPg`, `deleteAuditionSlotPg`, `assignShowTeamMemberPg`, `removeShowTeamMemberPg`, `updateProductionImagePg`, and `getOrgLeadershipPg`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 18 — Coverage: wardrobe-academy measurements

Estimated uncovered lines: 282

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: wardrobe-academy measurements` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/wardrobe-academy-repo.ts` lines 466-764
**Uncovered lines in this slice (from main @ coverage run):** 282
**Uncovered ranges in this slice:** 466-470 474-566 569-624 628-667 670-703 709-731 734-764
**Test file:** create `tests/unit/wardrobe-academy-measurements.test.ts`
**Cover:** Cover `getCastWithMeasurementsPg` and `savePersonMeasurementsPg`, including missing production and empty cast branches.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 19 — Coverage: core-repo passwords and billing

Estimated uncovered lines: 274

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: core-repo passwords and billing` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/core-repo.ts` lines 405-749
**Uncovered lines in this slice (from main @ coverage run):** 274
**Uncovered ranges in this slice:** 405-421 449 459-483 488-525 530-620 624-661 663-686 690-720 723-731
**Test file:** create `tests/unit/core-repo-auth.test.ts`
**Cover:** Cover `getPasswordAccountPg`, `getTenantAccessProfilePg`, `issueAccountSetupTokenPg`, `loadPasswordTokenProofPg`, `commitAuthorizedPasswordChangePg`, `registerUserPg`, `getOrganizationBillingPg`, and `updateOrganizationBillingPg`. Do not use real password hashes beyond what existing password tests already do; fake hashes are fine if the function only stores them.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 20 — Coverage: operations-repo attendance, client lists, and compliance

Estimated uncovered lines: 274

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: operations-repo attendance, client lists, and compliance` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/operations-repo.ts` lines 773-1147
**Uncovered lines in this slice (from main @ coverage run):** 274
**Uncovered ranges in this slice:** 773-815 818-848 853-877 881-903 907-932 935-941 945-967 987-994 1051 1055-1098 1102-1109 1113-1147
**Test file:** create `tests/unit/operations-repo-attendance.test.ts`
**Cover:** Cover `toggleAttendancePg`, `getAttendanceForEventPg`, `getScheduledSceneNamesForEventPg`, `getPerformancesClientPg`, `getAllProductionsClientPg`, `getAllVenuesClientPg`, `getAllSeasonsClientPg`, `getCastDemographicsPg`, and `getComplianceDataPg`. Include stale attendance replay and missing person/event branches.
**Skip:** None of the deleted operations exports live in this slice.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 21 — Coverage: cast size, archive, musicxml, and spaces media

Estimated uncovered lines: 261

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: cast size, archive, musicxml, and spaces media` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/db/cast-size-repo.ts` — 76 uncovered lines, 37.19% lines. Ranges: 32 39-42 44-68 71-94 98-119
- `app/lib/show-archive-helpers.ts` — 63 uncovered lines, 95.64% lines. Ranges: 41-42 44 63 194 206 230-231 281-282 443-444 524 811 813 830-840 847-848 920-936 955-972
- `app/lib/musicxml-sync.ts` — 56 uncovered lines, 94.06% lines. Ranges: 28 115-117 160-161 190-193 217-228 252-253 312 348-349 402 541 546 560 606 672-674 676-680 683-698
- `app/lib/spaces-media.ts` — 56 uncovered lines, 90.52% lines. Ranges: 19-21 36-37 49-50 162-164 195 239 305-306 329 385 393-406 411-430 434-439
- `app/lib/cast-size.ts` — 10 uncovered lines, 92.42% lines. Ranges: 12-13 106-113
**Estimated uncovered lines:** 261
**Test file:** `tests/unit/cast-size-spaces-coverage.test.ts`
**Cover:** Use `installDbCache` for `cast-size-repo.ts`. Spaces tests must not use real credentials; follow `tests/unit/spaces-media.test.ts`.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 22 — Coverage: quick-change, FOH, tech roster, and preset deck leftovers

Estimated uncovered lines: 259

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: quick-change, FOH, tech roster, and preset deck leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/quick-change-helpers.ts` — 47 uncovered lines, 90.69% lines. Ranges: 19 224 236-237 248 269-300 303 307 364-371
- `app/lib/foh-lobby-helpers.ts` — 46 uncovered lines, 95.43% lines. Ranges: 129-130 151-152 162-165 173 201-205 210 280-282 349 363-365 423-424 431 453 516-517 531 644-645 721-735
- `app/lib/tech-roster-helpers.ts` — 46 uncovered lines, 88.67% lines. Ranges: 46-47 52 68-69 104-137 287-293
- `app/lib/preset-deck-helpers.ts` — 42 uncovered lines, 89.09% lines. Ranges: 81-110 113-116 223 273-279
- `app/lib/duplicate-hygiene.ts` — 40 uncovered lines, 96.63% lines. Ranges: 197-198 204-208 214-221 341-344 564-567 740 827-828 850-863
- `app/lib/parent-qa-helpers.ts` — 38 uncovered lines, 92.78% lines. Ranges: 22 25 136 194 292-298 313-315 341-342 369-374 429-444
**Estimated uncovered lines:** 259
**Test file:** `tests/unit/ops-helpers-coverage.test.ts`
**Cover:** Pure helper tests. Cover remaining validation and empty-input branches.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 23 — Coverage: checkout and billing route leftovers

Estimated uncovered lines: 250

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: checkout and billing route leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/api/tickets/apple-pay-intent/route.ts` — 51 uncovered lines, 77.33% lines. Ranges: 43-46 72 82-108 113-124 130-132 141-143 169
- `app/api/classes/checkout/route.ts` — 49 uncovered lines, 64.49% lines. Ranges: 28-29 44-46 48-50 54-61 63-68 70-85 87-97
- `app/api/billing/checkout/route.ts` — 29 uncovered lines, 66.28% lines. Ranges: 35-38 40-42 44-47 54 56 62-73 76-79
- `app/api/checkout/route.ts` — 20 uncovered lines, 86.67% lines. Ranges: 71-74 81-82 85 98-99 103-106 110-111 115 121-124
- `app/api/billing/portal/route.ts` — 15 uncovered lines, 68.75% lines. Ranges: 34-48
- `app/api/productions/[productionId]/script/upload/route.ts` — 40 uncovered lines, 84.31% lines. Ranges: 16 69-70 113 137-140 159 185-214 227
- `app/api/intercom/token/handle-post.ts` — 46 uncovered lines, 88.75% lines. Ranges: 80-81 90-91 102-104 157-182 189-190 203 207-209 224-226 228 299-301
**Estimated uncovered lines:** 250
**Test file:** `tests/unit/checkout-route-coverage.test.ts`
**Cover:** Extend `tests/unit/delta-audit-hardening.test.ts` or `tests/unit/checkout-success-paths.test.ts`. Use `NextRequest`. Stub Stripe with a local fake; do not call real Stripe. Do not print secrets.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 24 — Coverage: operations-repo casting grid, playbill, and season board

Estimated uncovered lines: 221

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: operations-repo casting grid, playbill, and season board` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/operations-repo.ts` lines 1474-1847
**Uncovered lines in this slice (from main @ coverage run):** 221
**Uncovered ranges in this slice:** 1474-1481 1484-1508 1511-1551 1554-1589 1594-1635 1667-1705 1707-1736
**Test file:** create `tests/unit/operations-repo-casting-grid.test.ts`
**Cover:** Cover `saveCastingGridPg`, `clearCastingDataPg`, `getPlaybillDataPg`, `changeAuditionTimeSlotPg`, `assignMissingAuditionNumbersPg`, `getCheckoutDetailsPg`, and `getSeasonBoardPg`. `auditionNumber` is a string or null, not a number.
**Skip:** Do not test deleted exports `getPerformanceAnalyticsPg` or `deleteRowPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 25 — Coverage: mobile, intercom, SMS, and Apple auth leftovers

Estimated uncovered lines: 203

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: mobile, intercom, SMS, and Apple auth leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/mobile-bearer.ts` — 47 uncovered lines, 87.73% lines. Ranges: 57 97-98 121 127-150 232-239 255 262-264 288 328-333
- `app/lib/sms.ts` — 41 uncovered lines, 80.93% lines. Ranges: 18-19 38 105 107-109 118-147 178-181
- `app/lib/apple-auth.ts` — 36 uncovered lines, 82.61% lines. Ranges: 31 47 67 70-72 74 98-112 114-121 154 157-158 180-182
- `app/lib/upload-policy.ts` — 33 uncovered lines, 90.93% lines. Ranges: 32 95-102 149 180 185-186 188-189 197-198 208-209 274-275 291-292 333-342
- `app/lib/osc-bridge-helpers.ts` — 46 uncovered lines, 84.14% lines. Ranges: 50 62 79 81-83 85-88 110-113 121-143 237-245
**Estimated uncovered lines:** 203
**Test file:** `tests/unit/mobile-sms-auth-coverage.test.ts`
**Cover:** Use throwaway test secrets in the test process only. Do not print them.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 26 — Coverage: core-repo organization and people reads

Estimated uncovered lines: 190

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: core-repo organization and people reads` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/core-repo.ts` lines 1-404
**Uncovered lines in this slice (from main @ coverage run):** 190
**Uncovered ranges in this slice:** 20-25 37-38 42-44 51-52 97-111 114-163 169-176 202-204 219-220 230-233 244-269 321-325 328-340 354-404
**Test file:** create `tests/unit/core-repo-reads.test.ts`
**Cover:** Cover `getOrganizationBySlugPg`, `listOrganizationsPg`, `findWorkspacesForEmailPg`, `findBestPersonByEmail`, `findUserByEmailPg`, `getUserProfilePg`, `createGoogleUserPg`, `getPeoplePg`, `recordOnboardingRequestPg`, and `provisionOrganizationPg`.
**Skip:** Do not test deleted export `findUserByEmailClientPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 27 — Coverage: station pairing repo and station lifecycle leftovers

Estimated uncovered lines: 187

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: station pairing repo and station lifecycle leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/db/station-pairing-repo.ts` — 120 uncovered lines, 79.31% lines. Ranges: 20 151 164-167 169 191-193 355-404 406-460 485-489
- `app/lib/station-pairing.ts` — 35 uncovered lines, 91.78% lines. Ranges: 64-65 68-69 79-80 103 109 113 135-138 146-147 150-153 167 175 188 196 202-203 207-209 232-234 278-279 283-284
- `app/lib/station-lifecycle.ts` — 32 uncovered lines, 86.44% lines. Ranges: 64-68 71-78 126-131 174 176-178 181-182 205-208 210-212
**Estimated uncovered lines:** 187
**Test file:** `tests/unit/station-pairing.test.ts`
**Cover:** Extend `tests/unit/station-pairing.test.ts`. Cover remaining Postgres store methods and lifecycle branches. Copy the in-memory pairing store already in that file, and use `installDbCache` for the Postgres store.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 28 — Coverage: remaining helpers, first half

Estimated uncovered lines: 181

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: remaining helpers, first half` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/prop-inventory-helpers.ts` — 23 uncovered lines, 90.98% lines. Ranges: 105-110 118 204-205 223-236
- `app/lib/compliance-helpers.ts` — 21 uncovered lines, 89.39% lines. Ranges: 30-34 83-86 161-172
- `app/lib/season-planner-helpers.ts` — 21 uncovered lines, 91.95% lines. Ranges: 19 40-41 64-66 114-117 173 210-211 214-221
- `app/lib/audition-workflow-helpers.ts` — 18 uncovered lines, 92.62% lines. Ranges: 66-68 71 158 198-206 209-212
- `app/lib/midi-player.ts` — 18 uncovered lines, 97.24% lines. Ranges: 66-67 78 98-100 154 342-344 350-352 360 405 447-449
- `app/lib/rental-billing-helpers.ts` — 17 uncovered lines, 95.56% lines. Ranges: 84 242-245 250-253 276-277 280 328-332
- `app/lib/traffic-flow.ts` — 17 uncovered lines, 96.82% lines. Ranges: 43 45 51 53 240 249 253 384-393
- `app/lib/choreo-motion-helpers.ts` — 15 uncovered lines, 98.99% lines. Ranges: 57-58 194-196 200 202 902-909
- `app/lib/messaging-helpers.ts` — 31 uncovered lines, 91.99% lines. Ranges: 20 64-70 93-94 103-104 156-158 283-291 303-309
**Estimated uncovered lines:** 181
**Test file:** `tests/unit/helpers-coverage-sweep-a.test.ts`
**Cover:** One file may be split across two test files if it exceeds ~400 new test lines. For shifts, extend `tests/unit/shifts-routes.test.ts` and reuse `createMockDatabase`. Cover remaining branches so each listed file reaches 100% lines.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 29 — Coverage: remaining helpers, second half

Estimated uncovered lines: 181

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: remaining helpers, second half` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/action-input-schemas.ts` — 22 uncovered lines, 97.29% lines. Ranges: 54 86 110-111 120 128-129 170 209-214 217-224
- `app/lib/venue-market-distance.ts` — 22 uncovered lines, 95.24% lines. Ranges: 25-26 45 156-158 162-164 167-169 174 179-180 348-349 353-357
- `app/lib/ops-alerts.ts` — 20 uncovered lines, 91.45% lines. Ranges: 34 126-131 134-136 175-184
- `app/lib/p0-auth.ts` — 19 uncovered lines, 94.52% lines. Ranges: 52-53 95-97 137-138 220-221 291-300
- `app/lib/rental-order-helpers.ts` — 18 uncovered lines, 97.12% lines. Ranges: 29-30 53 195 204 230-231 350 430-439
- `app/lib/run-of-show-helpers.ts` — 17 uncovered lines, 94.89% lines. Ranges: 25-26 78-79 97-98 100-101 125 227 254-260
- `app/lib/db/shifts-repo.ts` — 16 uncovered lines, 95.31% lines. Ranges: 15-16 30-31 253 280-282 328-335
- `app/lib/text-hygiene.ts` — 16 uncovered lines, 97.53% lines. Ranges: 10 27 267 402 410 437-438 508-516
- `app/lib/rental-crm-helpers.ts` — 31 uncovered lines, 93.06% lines. Ranges: 41 43-44 46 125-128 139-143 215-217 220-221 223-224 297-300 339-345
**Estimated uncovered lines:** 181
**Test file:** `tests/unit/helpers-coverage-sweep-b.test.ts`
**Cover:** One file may be split across two test files if it exceeds ~400 new test lines. For shifts, extend `tests/unit/shifts-routes.test.ts` and reuse `createMockDatabase`. Cover remaining branches so each listed file reaches 100% lines.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 30 — Coverage: operations-repo scenes, events, and schedule

Estimated uncovered lines: 180

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: operations-repo scenes, events, and schedule` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/operations-repo.ts` lines 1-376
**Uncovered lines in this slice (from main @ coverage run):** 180
**Uncovered ranges in this slice:** 33-34 51-52 59-60 72 113-114 117-121 127-129 132-140 165-166 169-180 182-206 228-234 237-286 308 311-317 322-371
**Test file:** create `tests/unit/operations-repo-schedule.test.ts`
**Cover:** Cover `getScenesPg`, `getScenesForShowClientPg`, `getProductionEventsPg`, `getSlotsForShowClientPg`, `saveScheduleBatchPg`, `updateSceneLoadsPg`, and `updateSceneStatusPg`. Include missing-org, missing-production, and empty-slot branches. `saveScheduleBatchPg` calls `notifyCallBoardChange`; a push failure is already swallowed, so stub or allow that call to fail without treating it as a test failure.
**Skip:** Do not test deleted exports `getScheduleSlotsPg`, `getSceneAssignmentsPg`, or `clearSchedulePg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 31 — Coverage: phase3 spaces, rates, and lease metadata

Estimated uncovered lines: 179

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: phase3 spaces, rates, and lease metadata` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/phase3-repo.ts` lines 863-1182
**Uncovered lines in this slice (from main @ coverage run):** 179
**Uncovered ranges in this slice:** 863-890 893-960 966-982 986-1046 1051-1055
**Test file:** create `tests/unit/phase3-repo-spaces.test.ts`
**Cover:** Cover create/update/delete for venue spaces and rental rates, plus `saveVenueLeaseMetadataPg`. Deletes call `.returning()`, which the shared mock must support.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 32 — Coverage: audition-panel videos, callbacks, and slots

Estimated uncovered lines: 160

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: audition-panel videos, callbacks, and slots` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/audition-panel-repo.ts` lines 546-837
**Uncovered lines in this slice (from main @ coverage run):** 160
**Uncovered ranges in this slice:** 546-558 568-615 621-641 645-690 695-715 719-729
**Test file:** create `tests/unit/audition-panel-callbacks.test.ts`
**Cover:** Cover `saveAuditionVideoPg`, `saveGroupDanceVideoPg`, `updateCallbackStatusPg`, `updateAuditionSlotLegacyPg`, `bulkCreateAuditionSlotsPg`, `loadCallbackInviteRecipientsPg`, and `markCallbackAuditionsNotifiedPg`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 33 — Coverage: show-week, stage clock, volunteer, and daily-call leftovers

Estimated uncovered lines: 154

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: show-week, stage clock, volunteer, and daily-call leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/stage-clock-helpers.ts` — 44 uncovered lines, 84.23% lines. Ranges: 62-64 71 92-95 106-108 129-132 144 168-169 182-184 225-227 231-240 242 249-257
- `app/lib/volunteer-shifts-helpers.ts` — 44 uncovered lines, 94.75% lines. Ranges: 40 47 49 139-140 153-154 230 294-302 421-422 532-533 554 558-563 592-593 605-618
- `app/lib/show-week-types.ts` — 34 uncovered lines, 84.26% lines. Ranges: 32 65-67 71-80 161-167 171-183
- `app/lib/daily-call-helpers.ts` — 32 uncovered lines, 94.02% lines. Ranges: 28-29 124 126-138 154-156 172-173 182-184 186-187 189-190 245-246 308 414
**Estimated uncovered lines:** 154
**Test file:** `tests/unit/show-week-coverage.test.ts`
**Cover:** Extend `tests/unit/volunteer-shifts.test.ts` for volunteer leftovers. Cover remaining date, overlap, and status branches.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 34 — Coverage: family ledger reporter leftovers

Estimated uncovered lines: 153

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: family ledger reporter leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/family-ledger-helpers.ts` — 153 uncovered lines, 82.91% lines. Ranges: 18 34-35 120 197-199 210-211 467-595 602-616
**Estimated uncovered lines:** 153
**Test file:** `tests/unit/family-ledgers.test.ts`
**Cover:** Extend `tests/unit/family-ledgers.test.ts`. Lines 467-616 are season-pass, filter, and rollup functions that existing tests already call. First confirm whether the Node coverage table is mis-attributing those lines under tsx. If the functions execute and the table still lists them, record that reporter limitation in the PR. Do not add ignores for executable lines. Do not test deleted `isChargeCategory` or `isCreditCategory`.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 35 — Coverage: casting-repo family profile and audition details

Estimated uncovered lines: 132

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: casting-repo family profile and audition details` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/casting-repo.ts` lines 1046-1324
**Uncovered lines in this slice (from main @ coverage run):** 132
**Uncovered ranges in this slice:** 1052 1084-1147 1152-1212 1216-1221
**Test file:** create `tests/unit/casting-repo-family.test.ts`
**Cover:** Cover `getFamilyMembersPg`, `getAuditionGuardContextPg`, `householdOwnsExternalPersonPg`, `updateStudentMasterProfilePg`, and `updateAuditionDetailsPg`.
**Skip:** None.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 36 — Coverage: tiny leftover sweep 3

Estimated uncovered lines: 125

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tiny leftover sweep 3` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/show-playback.ts` — 14 uncovered, 97.49% lines. Ranges: 162-166 238-243 280 346-347
- `app/lib/committee-matcher.ts` — 12 uncovered, 97.9% lines. Ranges: 58 94-95 290-292 364 369-373
- `app/lib/features-helpers.ts` — 11 uncovered, 96.13% lines. Ranges: 104-105 204-205 229-235
- `app/lib/workspace-handoff.ts` — 11 uncovered, 93.25% lines. Ranges: 55-60 73 97-98 124-125
- `app/lib/venue-lease-helpers.ts` — 10 uncovered, 95.22% lines. Ranges: 77 94-95 162 172-177
- `app/lib/script-structure-validation.ts` — 9 uncovered, 96.74% lines. Ranges: 91-93 213-215 271-273
- `app/lib/schemas/casting.ts` — 8 uncovered, 96.68% lines. Ranges: 73 129 139 188 228-231
- `app/lib/script-document-editing.ts` — 7 uncovered, 97.87% lines. Ranges: 110-114 260-261
- `app/lib/mic-plot-helpers.ts` — 6 uncovered, 98.28% lines. Ranges: 21-22 41-42 233-234
- `app/lib/tv-stage-feed.ts` — 6 uncovered, 96.0% lines. Ranges: 16-18 142-144
- `app/lib/household-eligibility.ts` — 5 uncovered, 98.14% lines. Ranges: 70 155 174 220-221
- `app/lib/tenant-server.ts` — 5 uncovered, 93.15% lines. Ranges: 28-31 39
- `app/api/v1/shifts/[grantId]/drop/route.ts` — 4 uncovered, 93.1% lines. Ranges: 17-18 57-58
- `app/lib/schemas/schedule.ts` — 4 uncovered, 95.35% lines. Ranges: 32 74-76
- `app/lib/label-pdf.ts` — 3 uncovered, 97.54% lines. Ranges: 59-61
- `app/lib/script-document-validation.ts` — 3 uncovered, 98.51% lines. Ranges: 97 193-194
- `app/lib/db/role-helpers.ts` — 2 uncovered, 99.19% lines. Ranges: 112 187
- `app/lib/runner-alerts.ts` — 2 uncovered, 96.72% lines. Ranges: 20 38
- `app/lib/auth-guard.ts` — 1 uncovered, 99.12% lines. Ranges: 53
- `app/lib/calendar-ics.ts` — 1 uncovered, 97.56% lines. Ranges: 25
- `app/lib/scenario-clock.ts` — 1 uncovered, 98.04% lines. Ranges: 16
**Estimated uncovered lines:** 125
**Test file:** create `tests/unit/tiny-coverage-sweep-3.test.ts`, or extend the existing unit test that already imports the module.
**Cover:** exercise the listed ranges. Many of these ranges are branch tails, empty-input guards, or type-only lines that the reporter still counts. If a line is a type, comment, or blank, say so in the PR and do not add an ignore. Add a narrow `/* node:coverage ignore next */` only for an executable line that cannot be reached without changing app behavior, and name that line in the PR.
**Pattern:** copy the nearest existing unit test for that module.

## Ticket 37 — Coverage: tiny leftover sweep 4

Estimated uncovered lines: 125

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tiny leftover sweep 4` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/show-switcher-helpers.ts` — 14 uncovered, 91.03% lines. Ranges: 92-102 115-117
- `app/lib/donations-helpers.ts` — 12 uncovered, 95.16% lines. Ranges: 184-195
- `app/lib/present-audio-engine.ts` — 11 uncovered, 96.23% lines. Ranges: 104 135 156-161 196-198
- `app/lib/apns-dispatch.ts` — 10 uncovered, 98.0% lines. Ranges: 129-134 205 457-459
- `app/lib/captions-helpers.ts` — 10 uncovered, 93.98% lines. Ranges: 117-118 148-155
- `app/lib/parent-hub-helpers.ts` — 9 uncovered, 98.04% lines. Ranges: 319-327
- `app/lib/people-merge-helpers.ts` — 8 uncovered, 97.14% lines. Ranges: 20 135 226 235-239
- `app/lib/shift-check-in.ts` — 8 uncovered, 93.98% lines. Ranges: 43-44 53 56 91 107-109
- `app/lib/org-modules.ts` — 6 uncovered, 95.77% lines. Ranges: 21 136-140
- `app/[tenant]/(main)/production/[id]/blocking/demo-she-stoops.ts` — 5 uncovered, 99.71% lines. Ranges: 24 77 234 1354-1355
- `app/lib/audition-draft.ts` — 5 uncovered, 90.0% lines. Ranges: 38-42
- `app/lib/message-reactions.ts` — 5 uncovered, 96.18% lines. Ranges: 36 86-87 108-109
- `app/lib/tenant-utils.ts` — 5 uncovered, 97.11% lines. Ranges: 164-165 171-173
- `app/lib/stage-zones.ts` — 4 uncovered, 96.67% lines. Ranges: 78-81
- `app/lib/mobile-intercom.ts` — 3 uncovered, 95.24% lines. Ranges: 20 41-42
- `app/lib/test-scenarios-http.ts` — 3 uncovered, 87.5% lines. Ranges: 17-19
- `app/lib/media-presign.ts` — 2 uncovered, 97.01% lines. Ranges: 41 44
- `app/lib/script-validation-primitives.ts` — 2 uncovered, 98.74% lines. Ranges: 101-102
- `app/lib/batch7-finish.ts` — 1 uncovered, 98.91% lines. Ranges: 85
- `app/lib/gallery-projection.ts` — 1 uncovered, 96.88% lines. Ranges: 24
- `app/lib/script-music-validation.ts` — 1 uncovered, 99.28% lines. Ranges: 29
**Estimated uncovered lines:** 125
**Test file:** create `tests/unit/tiny-coverage-sweep-4.test.ts`, or extend the existing unit test that already imports the module.
**Cover:** exercise the listed ranges. Many of these ranges are branch tails, empty-input guards, or type-only lines that the reporter still counts. If a line is a type, comment, or blank, say so in the PR and do not add an ignore. Add a narrow `/* node:coverage ignore next */` only for an executable line that cannot be reached without changing app behavior, and name that line in the PR.
**Pattern:** copy the nearest existing unit test for that module.

## Ticket 38 — Coverage: tiny leftover sweep 1

Estimated uncovered lines: 111

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tiny leftover sweep 1` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/batch8-finish.ts` — 14 uncovered, 88.71% lines. Ranges: 44-46 48-54 99-100 115-116
- `app/lib/script-helpers.ts` — 11 uncovered, 96.07% lines. Ranges: 65 70 133-135 210-215
- `app/lib/audition-prefill.ts` — 10 uncovered, 86.11% lines. Ranges: 54-60 67 71-72
- `app/lib/db/donors-repo.ts` — 9 uncovered, 96.74% lines. Ranges: 229 235-242
- `app/lib/phase3-helpers.ts` — 9 uncovered, 95.14% lines. Ranges: 19-20 158-164
- `app/lib/phase2-helpers.ts` — 8 uncovered, 95.21% lines. Ranges: 22 61-64 152-154
- `app/lib/baserow.ts` — 7 uncovered, 96.9% lines. Ranges: 36-42
- `app/lib/audition-slot-planner.ts` — 6 uncovered, 92.41% lines. Ranges: 38-39 49-51 59
- `app/lib/parent-theme.ts` — 6 uncovered, 95.56% lines. Ranges: 17 126-130
- `app/lib/audition-email.ts` — 5 uncovered, 97.71% lines. Ranges: 209-213
- `app/lib/script-speech.ts` — 5 uncovered, 97.55% lines. Ranges: 21-22 61-62 114
- `app/lib/three-jolly-pigeons-song.ts` — 5 uncovered, 97.87% lines. Ranges: 42-43 213-215
- `app/lib/api-observability.ts` — 3 uncovered, 95.0% lines. Ranges: 40-41 54
- `app/lib/batch9.ts` — 3 uncovered, 96.59% lines. Ranges: 45 51 56
- `app/lib/notification-preferences.ts` — 3 uncovered, 94.92% lines. Ranges: 23 35 51
- `app/lib/auditions-projection.ts` — 2 uncovered, 97.01% lines. Ranges: 66-67
- `app/lib/phase4-helpers.ts` — 2 uncovered, 96.55% lines. Ranges: 38-39
- `app/lib/test-scenarios-gate.ts` — 2 uncovered, 97.5% lines. Ranges: 13-14
- `app/lib/mailbox-attachments.ts` — 1 uncovered, 97.83% lines. Ranges: 46
**Estimated uncovered lines:** 111
**Test file:** create `tests/unit/tiny-coverage-sweep-1.test.ts`, or extend the existing unit test that already imports the module.
**Cover:** exercise the listed ranges. Many of these ranges are branch tails, empty-input guards, or type-only lines that the reporter still counts. If a line is a type, comment, or blank, say so in the PR and do not add an ignore. Add a narrow `/* node:coverage ignore next */` only for an executable line that cannot be reached without changing app behavior, and name that line in the PR.
**Pattern:** copy the nearest existing unit test for that module.

## Ticket 39 — Coverage: scripture, cue, nav, and ticketing leftovers

Estimated uncovered lines: 108

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: scripture, cue, nav, and ticketing leftovers` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/scripture-helpers.ts` — 29 uncovered lines, 94.51% lines. Ranges: 136-139 143 278-287 333-334 353-361 404-406
- `app/lib/nav-helpers.ts` — 27 uncovered lines, 98.17% lines. Ranges: 28 58 89 128-132 873 938-941 1010-1023
- `app/lib/ticketing-integrity.ts` — 27 uncovered lines, 83.13% lines. Ranges: 12 42-44 89-90 105-110 114-128
- `app/lib/ticketing-helpers.ts` — 14 uncovered lines, 92.86% lines. Ranges: 14-15 106-107 124-126 149 175-180
- `app/lib/seat-picker-helpers.ts` — 11 uncovered lines, 93.37% lines. Ranges: 51 129-131 135-136 146-150
**Estimated uncovered lines:** 108
**Test file:** `tests/unit/ticketing-scripture-coverage.test.ts`
**Cover:** Pure helper tests plus any existing ticketing unit files.
**Pattern:** reuse the existing test file named above when one already imports the module; otherwise copy nearby unit tests in `tests/unit/`.

## Ticket 40 — Coverage: tiny leftover sweep 2

Estimated uncovered lines: 104

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: tiny leftover sweep 2` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Sources and current uncovered ranges:**
- `app/lib/permissions.ts` — 14 uncovered, 95.53% lines. Ranges: 39 129-133 264-271
- `app/lib/auth-rate-limit.ts` — 12 uncovered, 93.78% lines. Ranges: 27 133-139 160 180-182
- `app/lib/action-schemas.ts` — 11 uncovered, 99.15% lines. Ranges: 21 50 126-127 130 132-133 153 235-237
- `app/lib/script-draft-state.ts` — 9 uncovered, 95.79% lines. Ranges: 54 123-124 127 183 196-199
- `app/lib/reporting-helpers.ts` — 8 uncovered, 97.3% lines. Ranges: 15 194 226-231
- `app/lib/person-email.ts` — 7 uncovered, 96.3% lines. Ranges: 122-128
- `app/lib/cache-tags.ts` — 6 uncovered, 89.47% lines. Ranges: 28-33
- `app/lib/spaces-private.ts` — 6 uncovered, 96.03% lines. Ranges: 50 118 128 135-137
- `app/lib/family-profile.ts` — 5 uncovered, 93.83% lines. Ranges: 64 68-69 78-79
- `app/lib/tenant-config.ts` — 5 uncovered, 96.91% lines. Ranges: 16-17 97-98 120
- `app/api/v1/shifts/[grantId]/accept/route.ts` — 4 uncovered, 93.1% lines. Ranges: 17-18 57-58
- `app/lib/family-hub-check-in.ts` — 4 uncovered, 98.13% lines. Ranges: 205-208
- `app/lib/dialogue-clock.ts` — 3 uncovered, 96.59% lines. Ranges: 19-21
- `app/lib/performance-date.ts` — 3 uncovered, 96.88% lines. Ranges: 94-96
- `app/lib/batch6-finish.ts` — 2 uncovered, 97.59% lines. Ranges: 47 58
- `app/lib/public-audition-upload-client.ts` — 2 uncovered, 97.73% lines. Ranges: 72 88
- `app/lib/upload-validation.ts` — 2 uncovered, 97.65% lines. Ranges: 78-79
- `app/lib/qa-class-catalog.ts` — 1 uncovered, 99.6% lines. Ranges: 13
**Estimated uncovered lines:** 104
**Test file:** create `tests/unit/tiny-coverage-sweep-2.test.ts`, or extend the existing unit test that already imports the module.
**Cover:** exercise the listed ranges. Many of these ranges are branch tails, empty-input guards, or type-only lines that the reporter still counts. If a line is a type, comment, or blank, say so in the PR and do not add an ignore. Add a narrow `/* node:coverage ignore next */` only for an executable line that cannot be reached without changing app behavior, and name that line in the PR.
**Pattern:** copy the nearest existing unit test for that module.

## Ticket 41 — Coverage: productions-repo reads

Estimated uncovered lines: 54

You are working in the `open-backstage-casting` repo, a Next.js/TypeScript app. Unit tests use Node's built-in runner: `node --import tsx --test tests/unit/<file>.test.ts`. Full coverage is `npm run test:coverage`, which runs `tests/unit/*.test.ts` with `--experimental-test-coverage` and includes only `app/**` (excluding tests, `.next`, `node_modules`, `*.d.ts`, `coverage`, and `drizzle`). Node's coverage reporter only counts modules that a test actually imports. CI currently requires lines >= 80%, branches >= 65%, functions >= 75% via `scripts/check-coverage.ts`. Use Node 24.

This ticket is tests-only. Do not change application behavior, schemas, or coverage configuration. Do not print secrets or a real `DATABASE_URL`. Do not use a real database. For Postgres code, copy the in-memory cache mock: set `process.env.DATABASE_URL` to a fake local URL and assign `globalThis.__openBackstageDbCache = { url, pool: { end: async () => {} }, db }` as in `tests/unit/helpers/db-cache-mock.ts` and `tests/unit/delta-audit-hardening.test.ts`. Prefer importing `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. For shift grants, copy `createMockDatabase` in `tests/unit/shifts-routes.test.ts`. Restore env and the DB cache in `afterEach`.

Also add branch cases (missing tenant, empty rows, validation failures, error returns) so branch coverage does not drop. Skip any function that no longer exists; a previous dead-code PR removed unused repo exports.

Verify with:
- `node --import tsx --test <the test file>`
- `npx tsc --noEmit`
- `npm run lint -- --quiet`
- `npm run test:coverage` and confirm the target file's line coverage

Acceptance: the listed source file reaches 100% lines, or every remaining uncovered line is named with a reason it is unreachable. Do not add coverage ignores unless this ticket explicitly lists a line and a justification. Never add blanket ignores.

Open a pull request titled `Coverage: productions-repo reads` and put before/after coverage (lines, branches, functions, plus the target file's line %) in the PR body. Do not enable auto-merge and do not merge.

**Source:** `app/lib/db/productions-repo.ts` lines 1-346
**Uncovered lines in this slice (from main @ coverage run):** 54
**Uncovered ranges in this slice:** 23-24 35-36 44 69-74 77-80 82-84 186-209 220-223 263-265 267-268 296-298
**Test file:** create `tests/unit/productions-repo-reads.test.ts`
**Cover:** Cover `getAllShowsPg`, `getShowByIdPg`, `getProductionScriptDocumentPg`, `getActiveProductionPg`, `getAuditionProductionPg`, `getSeasonsPg`, `getMasterShowsPg`, `getStaffPositionsPg`, `getCreativeTeamPg`, and `getUserProductionRolePg`. Show queries return nested `{ prod, seasonName, venueName }` rows.
**Skip:** Do not test deleted export `getVenuesPg`.
**Pattern:** `tests/unit/helpers/db-cache-mock.ts` (`installDbCache`) and the throwing/returning DB cache in `tests/unit/delta-audit-hardening.test.ts`.

## Ticket 42 — Raise unit coverage floors after the suite holds

Estimated uncovered lines: 0

You are working in the `open-backstage-casting` repo. Do this ticket only after the coverage tickets before it have landed and `npm run test:coverage` on Node 24 reports stable numbers.

Current floors are lines 80, branches 65, functions 75 in:
- `package.json` script `test:coverage` (`--test-coverage-lines=80 --test-coverage-branches=65 --test-coverage-functions=75`)
- `scripts/check-coverage.ts` `DEFAULT_THRESHOLDS`
- `.github/workflows/ci.yml` summary text
- `tests/unit/check-coverage.test.ts`

Raise the floors in steps, and only to values the current suite already clears:
1. If lines are >= 90, set the line floor to 90.
2. If lines are >= 95, set the line floor to 95.
3. If lines are 100, set the line floor to 100.
4. Raise branches and functions to the highest whole numbers the suite currently clears, without exceeding the measured values.

Update all four places so CI, the checker, and the unit test agree. Do not change application behavior or schemas.

Verify with `npm run test:coverage`, `npm run test:coverage:check`, `npx tsc --noEmit`, and `npm test`.

Open a pull request titled `Raise unit coverage floors after 100% line coverage` with the measured before/after floors in the body. Do not enable auto-merge and do not merge.
