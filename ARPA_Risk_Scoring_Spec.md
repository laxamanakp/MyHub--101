## ARPA (Automated Risk Prediction Algorithm) – Risk Score Calculation

### 1. Purpose

The **ARPA risk score** is a composite metric (0–100) that estimates a patient’s clinical risk based on visits, adherence, appointments, and lab data.  
Higher scores indicate **higher risk** and drive tailored clinical recommendations.

---

### 2. Data Sources

The algorithm aggregates data from these tables:

- **Patients (`patients`)**
  - Basic patient information and `created_at` (used to estimate visit frequency).

- **Clinical Visits (`clinical_visits`)**
  - `visit_count`
  - `last_visit_date`
  - `first_visit_date`
  - `follow_up_count`
  - `emergency_count`

- **Prescriptions (`prescriptions`)**
  - `prescription_count`
  - `active_prescriptions`
  - `completed_prescriptions`
  - `cancelled_prescriptions`

- **Medication Adherence (`medication_adherence`, last 90 days)**
  - `avg_adherence` (average `adherence_percentage`)
  - `adherence_records` (number of records)
  - `missed_doses` (count where `taken = 0`)
  - `last_adherence_date`

- **ART Regimens (`art_regimen_drugs` + `art_regimens`)**
  - `regimen_count`
  - `total_missed_doses`

- **Lab Results (`lab_results`, latest 20)**
  - For each result: `test_code`, `test_name`, `result_value`, `unit`, `reported_at`, `is_critical`
  - Derived subsets:
    - **CD4 results**: where `test_code` or `test_name` contains `cd4`
    - **Viral load results**: where `test_code`/`test_name` contains `vl`, `viral`, or `viral load`
    - **Critical labs**: `is_critical = 1 / true`

- **Appointments (`appointments`)**
  - `total_appointments`
  - `completed_appointments`
  - `cancelled_appointments`
  - `no_show_appointments`
  - `last_appointment_date`

All of this is combined into:

- A numeric **risk score** (`riskScore`, 0–100)
- A detailed **risk factors** object (`risk_factors`, stored as JSON)
- A **risk level** (LOW, LOW-MEDIUM, MEDIUM, MEDIUM-HIGH, HIGH)
- A text **recommendation** string

---

### 3. Overall Scoring Approach

1. Start from **0 points**.  
2. For each risk domain (visits, adherence, appointments, labs, etc.), add points according to defined rules.  
3. After all contributions:
   - Round to one decimal place.
   - **Cap at 100**.  
4. Map the final score to a **risk level**.  
5. Generate **recommendations** based on the risk level.  
6. Persist:
   - Insert a record into `patient_risk_scores`.
   - Update `patients.arpa_risk_score` and `patients.arpa_last_calculated`.

---

### 4. Detailed Factor Rules

#### 4.1 Visit Frequency / Time Since Last Visit

- Compute **days since last visit**:
  - If there is a last visit date: difference between today and `last_visit_date`.
  - If no visits: assume **365 days** (worst case for this factor).

**Points added:**

| Condition (days since last visit) | Points added |
|-----------------------------------|--------------|
| > 180 days                        | +25          |
| > 90 days                         | +20          |
| > 60 days                         | +15          |
| > 30 days                         | +10          |
| > 14 days                         | +5           |

**Stored risk factors:**

- `daysSinceLastVisit`
- `visitFrequency` ≈ visits per month, estimated from `visit_count` and time since `patient.created_at`.

---

#### 4.2 Medication Adherence (Last 90 Days)

From `medication_adherence`:

- `adherencePercent = avg_adherence` (or 0 if null).  
- `missedDoseRate = (missed_doses / adherence_records) * 100` (or 0 if no records).

**Points for average adherence:**

| Condition (adherencePercent) | Points added |
|------------------------------|--------------|
| < 70%                        | +30          |
| < 80%                        | +25          |
| < 90%                        | +15          |
| < 95%                        | +10          |
| < 100%                       | +5           |

**Points for missed-dose rate:**

| Condition (missedDoseRate) | Points added |
|----------------------------|--------------|
| > 30%                      | +15          |
| > 20%                      | +10          |
| > 10%                      | +5           |

Also includes ART regimen adherence:

- `artMissedDoses = total_missed_doses` from ART regimen data (stored, not scored directly beyond the above logic).

**Stored risk factors:**

- `medicationAdherence` (rounded adherence %)
- `missedDoseRate`
- `artMissedDoses`

---

#### 4.3 Appointment Attendance

From `appointments`:

- `missedRate = (no_show_appointments / total_appointments) * 100` (or 0 if none).  
- `attendanceRate = (completed_appointments / total_appointments) * 100` (or 0 if none).

**Points for missed appointment rate:**

| Condition (missedRate) | Points added |
|------------------------|--------------|
| > 40%                  | +25          |
| > 30%                  | +20          |
| > 20%                  | +15          |
| > 10%                  | +10          |
| > 5%                   | +5           |

**Points for low attendance rate:**

- If `attendanceRate < 50` **and** `total_appointments > 3`: **+15**

**Stored risk factors:**

- `appointmentMissedRate`
- `appointmentAttendanceRate`

---

#### 4.4 Lab Compliance (Time Since Last Lab)

From the latest `lab_results` (any test):

- `daysSinceLastLab`:
  - If there is at least one result with `reported_at`: difference between today and most recent `reported_at`.
  - If no labs: assume **365 days**.

**Points for lack of recent labs:**

| Condition (daysSinceLastLab) | Points added |
|------------------------------|--------------|
| > 180 days                   | +20          |
| > 120 days                   | +15          |
| > 90 days                    | +10          |
| > 60 days                    | +5           |

**Stored risk factors:**

- `daysSinceLastLab`
- `criticalLabsCount` (number of `is_critical` results)

---

#### 4.5 CD4 Trend

From CD4‑filtered lab results (`test_code`/`test_name` contains `cd4`):

- If **2 or more** CD4 results:
  - `latestCD4` = most recent result.  
  - `previousCD4` = second most recent.  
  - `cd4Change = latestCD4 − previousCD4`.  
  - `cd4ChangePercent = (cd4Change / previousCD4) * 100` (if `previousCD4 > 0`).

  **Points based on absolute CD4 level:**

  | Condition (latestCD4) | Points added |
  |-----------------------|--------------|
  | < 200                 | +20          |
  | < 350                 | +10          |
  | < 500                 | +5           |

  **Points based on CD4 percentage decline:**

  | Condition (cd4ChangePercent) | Points added |
  |------------------------------|--------------|
  | < −20%                       | +15          |
  | < −10%                       | +10          |

  **Stored risk factor:**

  - `cd4Trend`:
    - `latest`
    - `previous`
    - `change`
    - `changePercent`

- If **exactly 1** CD4 result:

  | Condition (latestCD4) | Points added |
  |-----------------------|--------------|
  | < 200                 | +15          |
  | < 350                 | +8           |

  Stored as: `cd4Trend = { latest, previous: null }`.

---

#### 4.6 Viral Load

From viral‑load‑filtered lab results (where `test_code`/`test_name` contains `vl`, `viral`, or `viral load`):

- Consider the most recent viral load result:
  - `latestVL` = numeric parse of `result_value`.  
  - `latestVLText` = string form of `result_value`.

**Special treatment for undetectable values:**

- If `latestVLText` contains `undetectable` or `<` (e.g., `<20`):
  - Treat as **undetectable**.  
  - **No points added** for viral load.  
  - `viralLoad` stored as `{ value: "Undetectable", numeric: 0 }`.

**Otherwise, numeric thresholds:**

| Condition (latestVL) | Points added |
|----------------------|--------------|
| > 1000               | +25          |
| > 500                | +20          |
| > 200                | +15          |
| > 50                 | +10          |
| > 20                 | +5           |

**Stored risk factor:**

- `viralLoad = { value: latestVL, numeric: latestVL }`.

---

#### 4.7 Emergency Visits

From `clinical_visits`:

- If `emergency_count > 0`:
  - `emergencyRate = (emergency_count / visit_count) * 100` (or 0 if `visit_count` is 0).

**Points:**

| Condition (emergencyRate) | Points added |
|---------------------------|--------------|
| > 30%                     | +15          |
| > 20%                     | +10          |
| > 10%                     | +5           |

**Stored risk factor:**

- `emergencyVisitRate`

---

#### 4.8 Prescription Cancellations

From `prescriptions`:

- If `cancelled_prescriptions > 0`:
  - `cancelledRate = (cancelled_prescriptions / prescription_count) * 100` (or 0 if `prescription_count` is 0).

**Points:**

| Condition (cancelledRate) | Points added |
|---------------------------|--------------|
| > 30%                     | +10          |
| > 20%                     | +7           |
| > 10%                     | +5           |

**Stored risk factor:**

- `prescriptionCancelledRate`

---

#### 4.9 No Active Prescriptions

- If `active_prescriptions === 0` **and** `visit_count > 0`:
  - Add **+10** points.  
  - Set `noActivePrescriptions = true` in risk factors.

---

### 5. Final Score, Risk Levels, and Recommendations

#### 5.1 Score Finalization

- Sum all contributions from Sections 4.1–4.9.  
- Round to **one decimal place**.  
- **Cap at 100** (anything above is set to 100).

#### 5.2 Risk Level Thresholds

Risk level is determined from the final numeric score:

| Final score range | Risk level    |
|-------------------|--------------|
| ≥ 70              | HIGH         |
| ≥ 50              | MEDIUM-HIGH  |
| ≥ 40              | MEDIUM       |
| ≥ 20              | LOW-MEDIUM   |
| < 20              | LOW          |

These same thresholds are used both:

- When returning the current score via the API.  
- When listing high-risk patients.

#### 5.3 Clinical Recommendations (By Level)

- **HIGH (score ≥ 70)**  
  - Immediate intervention required.  
  - Urgent follow‑up appointment.  
  - Review medication adherence comprehensively.  
  - Conduct full clinical assessment.  
  - Provide additional support services and intensive case management.  
  - Close monitoring.

- **MEDIUM-HIGH (50 ≤ score < 70)**  
  - Schedule follow‑up within ~2 weeks.  
  - Review adherence and barriers.  
  - Provide additional counseling.  
  - Consider support services.  
  - Monitor patient closely.

- **MEDIUM (40 ≤ score < 50)**  
  - Schedule follow‑up appointment.  
  - Review adherence.  
  - Offer counseling if needed.  
  - Monitor progress.

- **LOW-MEDIUM (20 ≤ score < 40)**  
  - Continue current treatment plan.  
  - Maintain regular appointments.  
  - Maintain good medication adherence.  
  - Provide routine monitoring and support.

- **LOW (score < 20)**  
  - Low risk.  
  - Continue current regimen.  
  - Maintain regular appointments and adherence.  
  - Routine monitoring is sufficient.

---

### 6. Storage and API Exposure

- Each calculation stores a record in `patient_risk_scores`:
  - Fields: `risk_score_id`, `patient_id`, `score`, `risk_factors` (JSON), `recommendations`, `calculated_by`, `calculated_on`.

- The `patients` table is also updated:
  - `arpa_risk_score`
  - `arpa_last_calculated`

- API endpoints:
  - `GET /api/arpa/patient/:patientId`  
    Returns current ARPA score, risk level, and risk factors.
  - `GET /api/arpa/patient/:patientId/history?limit=N`  
    Returns recent history of ARPA scores with risk levels.
  - `POST /api/arpa/patient/:patientId/calculate`  
    Triggers a new calculation and returns the new result.
  - `GET /api/arpa/high-risk?threshold=X`  
    Returns patients with `arpa_risk_score >= X` (default X = 50), plus their risk levels.




