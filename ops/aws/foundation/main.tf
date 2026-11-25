resource "aws_budgets_budget" "jalapao_monitor" {
  name = "jalapao-monitor-budget"
  budget_type = "COST"
  time_unit = "MONTHLY"

  cost_types {
    include_credit = false
    include_discount = false
    include_refund = false
    use_amortized = false
    use_blended = false
  }

  notification {
    comparison_operator = "GREATER_THAN"
    threshold_type = "PERCENTAGE"
    threshold = 80
    notification_type = "EMAIL"

    subscribers {
      address = "jalapao-monitor-budget@example.com"
    }
  }


  name = "jalapao-monitor-budget"
  budget_type = "COST"
  time_unit = "MONTHLY"

  cost_types {
    include_credit = false
    include_discount = false
    include_refund = false
    use_amortized = false
    use_blended = false
  }

    include_credit = false
    include_discount = false
    include_refund = false
    use_amortized = false
    use_blended = false


  notification {
    comparison_operator = "GREATER_THAN"
    threshold_type = "PERCENTAGE"
    threshold = 80
    notification_type = "EMAIL"

  subscribers {
    address = "jalapao-monitor-budget@example.com"
  }
}
    address = "jalapao-monitor-budget@example.com"











  
  
  


