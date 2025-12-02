## ARPA Risk Score – Simple Explanation

### 1. What ARPA Is

ARPA is a **risk score from 0 to 100** that shows how likely a patient is to be at higher clinical risk.  
**Higher score = higher risk** and more attention needed.

---

### 2. What ARPA Looks At

ARPA combines information from several areas:

- **Clinic visits**
  - How often the patient comes.
  - How long it has been since the last visit.

- **Medication adherence**
  - How regularly the patient takes their medicines.
  - How many doses they miss.

- **Appointments**
  - How many appointments are scheduled.
  - How many are completed.
  - How many are missed or marked as “no show”.

- **Lab tests**
  - How recent the last lab test is.
  - CD4 results and whether they are going up or down.
  - Viral load results and whether they are high or undetectable.
  - Whether there are any critical lab results.

- **Emergency visits**
  - How many visits are emergencies compared to regular visits.

- **Prescriptions**
  - How many prescriptions the patient has.
  - How many are active versus cancelled.
  - Whether the patient has **no active prescriptions** even though they have clinic visits.

---

### 3. How the Score Is Calculated

1. Start from **0 points**.  
2. For each risk sign, add points. For example:
   - Long time since last visit → add points.  
   - Poor medication adherence → add points.  
   - Many missed appointments → add points.  
   - Old or missing lab tests → add points.  
   - Low CD4, rising or high viral load, many emergencies, or many cancelled prescriptions → add points.  
3. Add all the points together.  
4. Round the result and **cap it at 100**.

The result is the **ARPA risk score** for the patient.

---

### 4. Risk Levels

The final number is converted into a **risk level**:

| Final score | Risk level   |
|-------------|--------------|
| < 20        | LOW          |
| 20–39.9     | LOW–MEDIUM   |
| 40–49.9     | MEDIUM       |
| 50–69.9     | MEDIUM–HIGH  |
| 70–100      | HIGH         |

---

### 5. What Clinicians Should Do

- **LOW**
  - Patient is currently low risk.  
  - Continue the current plan, appointments, and routine monitoring.

- **LOW–MEDIUM**
  - Slightly higher risk than LOW, but still relatively stable.  
  - Continue current care, watch for early warning signs, keep good adherence.

- **MEDIUM**
  - Noticeable risk.  
  - Review adherence and recent visits.  
  - Consider extra counseling and closer follow‑up.

- **MEDIUM–HIGH**
  - Significant risk.  
  - Schedule follow‑up in the near term (e.g., within two weeks).  
  - Review medications, address barriers, and add support services if needed.

- **HIGH**
  - High risk patient.  
  - Needs urgent attention and closer monitoring.  
  - Arrange urgent follow‑up appointment, full clinical review, and strong support (e.g., intensive case management, adherence counseling).

---

### 6. How the System Uses ARPA

- Each time ARPA is calculated, the system:
  - Saves the score and the detailed reasons (risk factors) in `patient_risk_scores`.  
  - Updates the patient’s current ARPA score on their record.  
  - Makes the score and risk level available through the API and UI so clinicians can see:
    - The **current risk score and level**, and  
    - The **main drivers** behind the risk score.

In simple terms: **ARPA helps identify which patients need more attention, sooner, based on their real data.**




