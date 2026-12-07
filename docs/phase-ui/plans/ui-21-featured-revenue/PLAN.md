# UI-21 featured buildings

For the homepage, rank buildings that pass the public inventory visibility check, including fully occupied buildings. Use the current Hanoi calendar month through today and the two preceding months. Share the RPT-01 income events with the staff report. Include collected monthly/final invoices and deposits applied at settlement. Break ties by ascending building ID and limit the result to three.

Serve the ordered cards through GET /api/v1/public/buildings/featured. Each card includes public building information, vacancy count and the lowest available rent. Keep revenue and transaction details on the server. Reuse the existing facade assets, district catalog links and full map.

Verify Hanoi year rollover, eligible buildings, ranking, ties, response fields, empty inventory, per-building counts and the order rendered on the homepage.
